"""Deterministic, offline resume extraction for PDF and DOCX files.

The parser intentionally returns suggestions with confidence estimates. It does not
perform OCR, verify credentials, or call third-party services.
"""
from __future__ import annotations

import io
import re
from collections import defaultdict
from datetime import date
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from docx import Document
from pypdf import PdfReader

MAX_RESUME_BYTES = 10 * 1024 * 1024

SECTION_PATTERNS: dict[str, tuple[str, ...]] = {
    "summary": (r"summary", r"professional summary", r"career objective", r"objective", r"profile"),
    "education": (r"education", r"academic background", r"qualifications", r"academics"),
    "skills": (r"technical skills", r"skills", r"core competencies", r"technologies", r"tools"),
    "projects": (r"projects", r"personal projects", r"academic projects", r"key projects"),
    "experience": (r"experience", r"work experience", r"employment", r"internships?", r"professional experience"),
    "certifications": (r"certifications?", r"licenses", r"courses", r"awards", r"achievements"),
    "links": (r"links", r"profiles", r"social profiles", r"contact"),
}

SKILL_ONTOLOGY: dict[str, tuple[str, ...]] = {
    "Python": ("python", "py"),
    "SQL": ("sql", "structured query language"),
    "MySQL": ("mysql",),
    "PostgreSQL": ("postgresql", "postgres"),
    "FastAPI": ("fastapi",),
    "React": ("react", "reactjs", "react.js"),
    "TypeScript": ("typescript", "ts"),
    "JavaScript": ("javascript", "js"),
    "Node.js": ("node.js", "nodejs"),
    "Docker": ("docker",),
    "Git": ("git", "github"),
    "Machine Learning": ("machine learning", "ml"),
    "Pandas": ("pandas",),
    "NumPy": ("numpy",),
    "Java": ("java",),
    "C++": ("c++", "cpp"),
    "C": ("c programming",),
    "HTML": ("html",),
    "CSS": ("css",),
    "Tailwind CSS": ("tailwind css", "tailwind"),
    "SQLite": ("sqlite",),
    "MongoDB": ("mongodb",),
    "AWS": ("aws", "amazon web services"),
    "Power BI": ("power bi",),
    "Excel": ("microsoft excel", "excel"),
    "Figma": ("figma",),
    "TensorFlow": ("tensorflow",),
    "PyTorch": ("pytorch",),
    "scikit-learn": ("scikit-learn", "sklearn"),
    "REST APIs": ("rest api", "rest apis", "restful"),
    "Linux": ("linux",),
    "Agile": ("agile", "scrum"),
}

DEGREE_PATTERN = re.compile(
    r"\b(B\.?Tech|B\.?E\.?|B\.?Sc|BCA|MCA|M\.?Tech|M\.?Sc|MBA|Ph\.?D\.?|"
    r"Bachelor(?:'s)?|Master(?:'s)?|Diploma)\b[^\n,;]{0,90}",
    re.IGNORECASE,
)
DATE_PATTERN = re.compile(r"\b(20\d{2}|19\d{2})\b")
EMAIL_PATTERN = re.compile(r"(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+", re.IGNORECASE)
PHONE_PATTERN = re.compile(r"(?<!\w)(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,5}\)?[\s.-]?)?\d{3,5}[\s.-]?\d{4}(?!\w)")
URL_PATTERN = re.compile(r"(?:https?://|www\.|linkedin\.com/|github\.com/)[^\s<>]+", re.IGNORECASE)
ABC_PATTERN = re.compile(r"\b(?:ABC\s*(?:ID|IDENTITY)?\s*[:#-]?\s*)?(\d{12})\b", re.IGNORECASE)
CGPA_PATTERN = re.compile(r"\b(?:CGPA|C\.G\.P\.A\.?|GPA)\s*[:=-]?\s*(\d{1,2}(?:\.\d{1,2})?)\s*(?:/\s*(10|4))?", re.IGNORECASE)
PERCENT_PATTERN = re.compile(r"\b(?:percentage|percent|marks)\s*[:=-]?\s*(\d{1,3}(?:\.\d{1,2})?)\s*%", re.IGNORECASE)
SEMESTER_PATTERN = re.compile(r"\b(?:semester|sem)\s*[-:]?\s*(\d{1,2})\b[^\n]{0,50}?\b(?:SGPA|GPA)\s*[:=-]?\s*(\d(?:\.\d{1,3})?)", re.IGNORECASE)


def _normalise_text(value: str) -> str:
    value = value.replace("\u00a0", " ").replace("\uf0b7", "•").replace("\uf0a7", "•")
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    value = re.sub(r"[\t ]+", " ", value)
    value = re.sub(r"\n[ ]+", "\n", value)
    value = re.sub(r"\n{3,}", "\n\n", value)
    return value.strip()


def _extract_docx(content: bytes) -> str:
    document = Document(io.BytesIO(content))
    blocks: list[tuple[int, str]] = []
    for paragraph in document.paragraphs:
        text = paragraph.text.strip()
        if text:
            blocks.append((paragraph._p.getroottree().getpath(paragraph._p).count("/"), text))
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                blocks.append((1, " | ".join(cells)))
    return _normalise_text("\n".join(text for _, text in blocks))


def _extract_pdf(content: bytes) -> str:
    reader = PdfReader(io.BytesIO(content), strict=False)
    pages = [page.extract_text(extraction_mode="layout") or page.extract_text() or "" for page in reader.pages]
    text = _normalise_text("\n".join(pages))
    if text:
        return text
    try:
        import pdfplumber
    except ImportError:
        return text
    with pdfplumber.open(io.BytesIO(content)) as pdf:
        return _normalise_text("\n".join(page.extract_text(layout=True) or "" for page in pdf.pages))


def extract_resume_text(content: bytes, filename: str) -> str:
    if not content:
        raise ValueError("The resume is empty.")
    if len(content) > MAX_RESUME_BYTES:
        raise ValueError("The resume exceeds the 10 MiB upload limit.")
    extension = Path(filename).suffix.lower()
    if extension == ".pdf":
        if not content.startswith(b"%PDF-"):
            raise ValueError("The uploaded file is not a valid PDF.")
        text = _extract_pdf(content)
    elif extension == ".docx":
        if not content.startswith(b"PK"):
            raise ValueError("The uploaded file is not a valid DOCX.")
        try:
            text = _extract_docx(content)
        except Exception as exc:
            raise ValueError("The DOCX document could not be read.") from exc
    else:
        raise ValueError("Only PDF and DOCX resumes are supported.")
    if not text:
        raise ValueError("No readable text was found. Image-only resumes require OCR and are not supported.")
    return text


def _segment_sections(text: str) -> dict[str, str]:
    patterns = {
        name: re.compile(r"^\s*(?:" + "|".join(values) + r")\s*[:|\-]?\s*$", re.IGNORECASE)
        for name, values in SECTION_PATTERNS.items()
    }
    sections: dict[str, list[str]] = defaultdict(list)
    current = "header"
    for line in text.splitlines():
        candidate = line.strip().strip("•|:- ")
        matched = next((name for name, pattern in patterns.items() if pattern.fullmatch(candidate)), None)
        if matched:
            current = matched
        else:
            sections[current].append(line.strip())
    return {name: "\n".join(lines).strip() for name, lines in sections.items()}


def _clean_url(value: str) -> str:
    url = value.rstrip(".,;)]}")
    if url.lower().startswith(("www.", "linkedin.com/", "github.com/")):
        url = "https://" + url
    parsed = urlparse(url)
    return url if parsed.scheme in {"http", "https"} and parsed.netloc else ""


def _extract_links(text: str) -> dict[str, str | None]:
    links = [_clean_url(match.group(0)) for match in URL_PATTERN.finditer(text)]
    links = [url for url in links if url]
    linkedin = next((url for url in links if "linkedin.com/" in url.lower()), None)
    github = next((url for url in links if "github.com/" in url.lower()), None)
    portfolio = next((url for url in links if url not in {linkedin, github}), None)
    return {"linkedin_url": linkedin, "github_url": github, "portfolio_url": portfolio}


def _extract_name(text: str) -> tuple[str | None, float]:
    lines = [line.strip(" •|\t") for line in text.splitlines() if line.strip()]
    for line in lines[:8]:
        if re.search(r"@|linkedin|github|www\.", line, re.IGNORECASE):
            continue
        if EMAIL_PATTERN.search(line) or URL_PATTERN.search(line) or PHONE_PATTERN.search(line):
            continue
        if re.search(r"\d", line) or len(line) > 65:
            continue
        words = line.split()
        if 2 <= len(words) <= 5 and all(re.fullmatch(r"[A-Za-z][A-Za-z'.-]*", word) for word in words):
            return " ".join(word.capitalize() for word in words), 0.78
    return None, 0.0


def _extract_skills(text: str) -> list[str]:
    normalised = re.sub(r"[^a-z0-9+#. ]", " ", text.lower())
    found = []
    for canonical, aliases in SKILL_ONTOLOGY.items():
        for alias in aliases:
            needle = re.escape(alias.lower())
            if re.search(r"(?<![a-z0-9])" + needle + r"(?![a-z0-9])", normalised):
                found.append(canonical)
                break
    return sorted(set(found), key=str.casefold)


def _extract_projects(section: str, full_text: str) -> list[dict[str, Any]]:
    if not section:
        return []
    chunks = [chunk.strip() for chunk in re.split(r"\n(?=[^\n]{2,100}(?:\n|$))", section) if chunk.strip()]
    projects: list[dict[str, Any]] = []
    for chunk in chunks[:20]:
        lines = [re.sub(r"^[•*\-–]\s*", "", line).strip() for line in chunk.splitlines() if line.strip()]
        if not lines:
            continue
        first = re.sub(r"\s*[-|:](?:\s|$).*$", "", lines[0]).strip()
        title = first[:255] or "Project"
        description = " ".join(lines[1:])[:4000] or lines[0][:4000]
        stack_text = chunk.lower()
        stack = [skill for skill in _extract_skills(stack_text)]
        urls = [_clean_url(m.group(0)) for m in URL_PATTERN.finditer(chunk)]
        urls = [url for url in urls if url]
        projects.append({
            "title": title,
            "description": description,
            "tech_stack": stack,
            "repo_url": next((url for url in urls if "github.com/" in url.lower()), None),
            "live_url": next((url for url in urls if "github.com/" not in url.lower()), None),
        })
    return projects


def _extract_certifications(section: str) -> list[dict[str, Any]]:
    results = []
    issuers = ("AWS", "NPTEL", "Coursera", "IEEE", "Google", "Microsoft", "Cisco", "IBM", "Udemy")
    for raw in section.splitlines():
        line = re.sub(r"^[•*\-–]\s*", "", raw).strip()
        if not line:
            continue
        year_match = DATE_PATTERN.search(line)
        issuer = next((name for name in issuers if name.lower() in line.lower()), None)
        title = re.sub(r"\s*[,|(-]?\s*(?:19|20)\d{2}\)?\s*$", "", line).strip()
        if len(title) > 255:
            title = title[:255]
        results.append({"title": title, "issuer": issuer, "year": int(year_match.group(1)) if year_match else None})
    return results[:30]


def _extract_experience(section: str) -> list[dict[str, Any]]:
    entries = []
    for chunk in re.split(r"\n(?=[^\n]{2,100}\n)", section):
        lines = [re.sub(r"^[•*\-–]\s*", "", line).strip() for line in chunk.splitlines() if line.strip()]
        if not lines:
            continue
        first = lines[0]
        entries.append({
            "role": first[:180],
            "organization": lines[1][:180] if len(lines) > 1 else None,
            "duration": next((match.group(0) for match in re.finditer(r"(?:\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(?:19|20)\d{2}\s*(?:-|–|to)\s*(?:Present|Current|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+)?(?:19|20)\d{2}", chunk, re.IGNORECASE)), None),
            "highlights": lines[2:] if len(lines) > 2 else lines[1:],
        })
    return entries[:20]


def parse_resume_bytes(content: bytes, filename: str) -> dict[str, Any]:
    text = extract_resume_text(content, filename)
    sections = _segment_sections(text)
    header = sections.get("header", "")
    summary = sections.get("summary", "")
    full_name, name_confidence = _extract_name(header or text)
    email_match = EMAIL_PATTERN.search(text)
    phone_match = PHONE_PATTERN.search(header or text)
    abc_match = ABC_PATTERN.search(text)
    cgpa_match = CGPA_PATTERN.search(text)
    percentage_match = PERCENT_PATTERN.search(text)
    degree_match = DEGREE_PATTERN.search(sections.get("education", "") or text)
    education_records = []
    education_text = sections.get("education", "")
    for education_line in education_text.splitlines():
        line = education_line.strip(" •|-–")
        if not line:
            continue
        degree = DEGREE_PATTERN.search(line)
        if not degree:
            continue
        remainder = line[degree.end():].strip(" ,|–-")
        institution_name = None
        field_of_study = remainder or None
        if " | " in line:
            parts = [part.strip() for part in line.split(" | ") if part.strip()]
            if len(parts) >= 2:
                institution_name = parts[1][:255]
                field_of_study = parts[0][:255]
        if institution_name:
            education_records.append({
                "qualification": degree.group(0).strip(),
                "institution_name": institution_name,
                "field_of_study": field_of_study,
            })
    year_matches = [int(value) for value in DATE_PATTERN.findall(text)]
    admission_year = min(year_matches) if year_matches else None
    skills = _extract_skills("\n".join([sections.get("skills", ""), sections.get("projects", ""), sections.get("experience", ""), text]))
    links = _extract_links(text)
    projects = _extract_projects(sections.get("projects", ""), text)
    certifications = _extract_certifications(sections.get("certifications", ""))
    experience = _extract_experience(sections.get("experience", ""))
    semester_records = [
        {"semester_number": int(match.group(1)), "sgpa": float(match.group(2))}
        for match in SEMESTER_PATTERN.finditer(text)
    ]

    cgpa = float(cgpa_match.group(1)) if cgpa_match else None
    cgpa_scale = int(cgpa_match.group(2)) if cgpa_match and cgpa_match.group(2) else (4 if cgpa is not None and cgpa <= 4 else 10)
    if cgpa is not None and cgpa_scale == 4:
        cgpa = round(cgpa * 2.5, 2)
    if cgpa is not None and cgpa > 10:
        cgpa = None

    headline = None
    if degree_match and skills:
        headline = f"{degree_match.group(1).strip()} · {', '.join(skills[:3])}"[:255]
    elif skills:
        headline = f"Skilled in {', '.join(skills[:3])}"[:255]

    fields = {
        "full_name": full_name,
        "email": email_match.group(0) if email_match else None,
        "phone_number": phone_match.group(0) if phone_match else None,
        "headline": headline,
        "bio": summary[:4000] if summary else None,
        "abc_id": abc_match.group(1) if abc_match else None,
        "cgpa": cgpa,
        "percentage": float(percentage_match.group(1)) if percentage_match else None,
        "admission_year": admission_year,
        "degree": degree_match.group(0).strip() if degree_match else None,
        "education": education_records,
        "current_semester": max((item["semester_number"] for item in semester_records), default=None),
        "skills": skills,
        "projects": projects,
        "certifications": certifications,
        "experience": experience,
        "semester_records": semester_records,
        **links,
    }
    confidence = {
        "full_name": name_confidence,
        "email": 0.99 if fields["email"] else 0.0,
        "phone_number": 0.85 if fields["phone_number"] else 0.0,
        "headline": 0.62 if headline else 0.0,
        "bio": 0.9 if summary else 0.0,
        "abc_id": 0.98 if fields["abc_id"] else 0.0,
        "cgpa": 0.94 if cgpa is not None else 0.0,
        "percentage": 0.9 if fields["percentage"] is not None else 0.0,
        "admission_year": 0.48 if admission_year else 0.0,
        "degree": 0.82 if degree_match else 0.0,
        "current_semester": 0.9 if fields["current_semester"] else 0.0,
        "skills": min(0.98, 0.58 + min(len(skills), 8) * 0.05) if skills else 0.0,
        "projects": 0.82 if projects else 0.0,
        "certifications": 0.8 if certifications else 0.0,
        "experience": 0.76 if experience else 0.0,
        "semester_records": 0.9 if semester_records else 0.0,
        "linkedin_url": 0.98 if links["linkedin_url"] else 0.0,
        "github_url": 0.98 if links["github_url"] else 0.0,
        "portfolio_url": 0.85 if links["portfolio_url"] else 0.0,
    }
    return {
        "text": text,
        "sections": sections,
        "extracted_profile": fields,
        "confidence_scores": confidence,
        "suggested_naac_records": [
            {"naac_criterion": "1.3.2_experiential_learning", "title": item["role"],
             "issuing_body_or_journal": item.get("organization") or "Self-reported internship",
             "event_date": date.today().isoformat()}
            for item in experience
        ],
    }
