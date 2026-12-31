from __future__ import annotations

import io
import hashlib
import zipfile
from datetime import date

import pytest
from docx import Document
from reportlab.pdfgen import canvas

from app.services.resume_parser import parse_resume_bytes


def _docx_bytes() -> bytes:
    document = Document()
    document.add_paragraph("Dhruv Sharma")
    document.add_paragraph("dhruv@example.com | +91 98765 43210")
    document.add_paragraph("linkedin.com/in/dhruv-sharma")
    document.add_paragraph("github.com/dhruv108-maker")
    document.add_paragraph("ABC ID: 123456789012")
    document.add_paragraph("Professional Summary")
    document.add_paragraph("Computer science student focused on backend engineering.")
    document.add_paragraph("Education")
    table = document.add_table(rows=2, cols=2)
    table.cell(0, 0).text = "B.Tech Computer Science"
    table.cell(0, 1).text = "2023 - 2027"
    table.cell(1, 0).text = "CGPA: 8.60/10"
    table.cell(1, 1).text = "Semester 4 SGPA: 8.40"
    document.add_paragraph("Technical Skills")
    document.add_paragraph("Python, SQL, React, FastAPI, TypeScript")
    document.add_paragraph("Projects")
    document.add_paragraph("Kairos Placement Platform")
    document.add_paragraph("Built a FastAPI and React platform using PostgreSQL and Docker.")
    document.add_paragraph("Certifications")
    document.add_paragraph("AWS Cloud Practitioner - AWS 2025")
    stream = io.BytesIO()
    document.save(stream)
    return stream.getvalue()


def _pdf_bytes() -> bytes:
    stream = io.BytesIO()
    document = canvas.Canvas(stream)
    text = document.beginText(48, 790)
    lines = [
        "Dhruv Sharma",
        "dhruv@example.com | +91 98765 43210",
        "linkedin.com/in/dhruv-sharma",
        "github.com/dhruv108-maker",
        "ABC ID: 123456789012",
        "Education",
        "B.Tech Computer Science",
        "CGPA: 8.60/10",
        "Technical Skills",
        "Python, SQL, React",
        "Projects",
        "Kairos Placement Platform",
        "Built with Python, React and SQL.",
        "Certifications",
        "NPTEL Programming Certificate 2025",
    ]
    for line in lines:
        text.textLine(line)
    document.drawText(text)
    document.save()
    return stream.getvalue()


@pytest.mark.parametrize(("filename", "content_factory"), [
    ("student.docx", _docx_bytes),
    ("student.pdf", _pdf_bytes),
])
def test_resume_parser_extracts_profile_and_entities(filename, content_factory):
    parsed = parse_resume_bytes(content_factory(), filename)
    profile = parsed["extracted_profile"]
    assert profile["full_name"] == "Dhruv Sharma"
    assert profile["email"] == "dhruv@example.com"
    assert profile["linkedin_url"].startswith("https://linkedin.com/in/")
    assert profile["github_url"].startswith("https://github.com/")
    assert profile["abc_id"] == "123456789012"
    assert profile["cgpa"] == 8.6
    assert {"Python", "SQL", "React"} <= set(profile["skills"])
    assert profile["projects"]
    assert profile["certifications"]
    assert all(0.0 <= value <= 1.0 for value in parsed["confidence_scores"].values())
    assert len(hashlib.sha256(content_factory()).hexdigest()) == 64


def test_resume_parser_rejects_unsupported_and_malformed_uploads():
    with pytest.raises(ValueError, match="Only PDF and DOCX"):
        parse_resume_bytes(b"plain text", "resume.txt")
    with pytest.raises(ValueError, match="valid PDF"):
        parse_resume_bytes(b"not a pdf", "resume.pdf")


def test_resume_parser_rejects_oversized_content():
    with pytest.raises(ValueError, match="10 MiB"):
        parse_resume_bytes(b"x" * (10 * 1024 * 1024 + 1), "resume.pdf")
