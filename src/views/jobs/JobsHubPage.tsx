import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useSearchParams, useParams } from "react-router";
import {
  ArrowLeft, ArrowUpRight, Award, Bookmark, BriefcaseBusiness, Building2,
  CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, ExternalLink,
  MapPin, RefreshCw, Search, SlidersHorizontal, Users, X,
} from "lucide-react";
import { apiRequest, ApiError, type KairosAccount } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type JobSource = "all" | "kairos" | "hiringcafe";
type Recommendation = { opportunity_id:string; title:string; company_name:string; location:string; workplace_mode:string; stipend_display:string; deadline_date:string|null; match_percentage:number; exact_matched_skills:Array<{required:string;matched_via:string;similarity:number;match_type:string}>; semantic_matched_skills:Array<{required:string;matched_via:string;similarity:number;match_type:string}>; missing_skills:string[]; match_reason_summary:string; match_breakdown:{required_skills:number;preferred_and_text:number;academic_and_career_fit:number;weights:Record<string,number>} };
type RecommendationResponse = {top_recommendations:Recommendation[];student_skill_count:number;ontology_expansions_applied:number};
type Company = { id?: string | null; name?: string | null; website?: string | null };
type Opportunity = {
  id: string;
  title: string;
  image_url?: string | null;
  summary?: string | null;
  description?: string | null;
  location?: string | null;
  application_deadline?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  lifecycle_status?: string | null;
  opportunity_type?: string | null;
  employment_type?: string | null;
  work_mode?: string | null;
  department?: string | null;
  experience_min_years?: number | string | null;
  experience_max_years?: number | string | null;
  compensation_min?: number | string | null;
  compensation_max?: number | string | null;
  compensation_currency?: string | null;
  compensation_period?: string | null;
  compensation_visible?: boolean;
  required_skills?: string[] | null;
  preferred_skills?: string[] | null;
  education_requirements?: string | null;
  public_application_url?: string | null;
  created_at?: string | null;
  company?: Company | null;\n  recommendation?: Recommendation;
};
type PageResult = { items: Opportunity[]; limit: number; offset: number; hasMore?: boolean };
type Application = {
  id: string;
  opportunity_id?: string;
  status: string;
  applied_at?: string | null;
  opportunity?: Opportunity & { company_name?: string | null };
};

type CampusDrive = {
  id: string;
  name: string;
  description?: string | null;
  starts_on?: string | null;
  ends_on?: string | null;
  status: string;
  eligibility?: { status: string; reason_codes: string[] };
};
type CampusOpportunity = Opportunity & {
  eligibility?: { status: string; reason_codes: string[] };
};

const PAGE_SIZE = 12;
const TYPES = [
  { label: "All opportunities", value: "" },
  { label: "Internships", value: "INTERNSHIP" },
  { label: "Jobs", value: "JOB" },
];
const MODES = [
  { label: "Any workplace", value: "" },
  { label: "On-site", value: "ONSITE" },
  { label: "Hybrid", value: "HYBRID" },
  { label: "Remote", value: "REMOTE" },
];
const EMPLOYMENT_TYPES = [
  { label: "Any employment type", value: "" },
  { label: "Full-time", value: "FULL_TIME" },
  { label: "Part-time", value: "PART_TIME" },
  { label: "Internship", value: "INTERNSHIP" },
  { label: "Contract", value: "CONTRACT" },
  { label: "Temporary", value: "TEMPORARY" },
];
const POSTED_WINDOWS = [
  { label: "Any time", value: "" },
  { label: "Past 24 hours", value: "1" },
  { label: "Past 7 days", value: "7" },
  { label: "Past 30 days", value: "30" },
];

function dateLabel(value?: string | null) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function isDeadlinePassed(value?: string | null) {
  if (!value) return false;
  const deadline = value.slice(0, 10);
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return deadline < today;
}
function salaryLabel(job: Opportunity) {
  if (!job.compensation_visible || (job.compensation_min == null && job.compensation_max == null)) return null;
  const currency = job.compensation_currency || "INR";
  const format = (value: string | number) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value));
  const range = job.compensation_min != null && job.compensation_max != null
    ? `${format(job.compensation_min)}–${format(job.compensation_max)}`
    : format((job.compensation_min ?? job.compensation_max) as string | number);
  return `${currency} ${range}${job.compensation_period ? ` / ${job.compensation_period.toLowerCase()}` : ""}`;
}
function companyInitials(name?: string | null) {
  return (name || "Kairos").trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
}
const JOB_IMAGE_URLS = [
  "https://images.unsplash.com/photo-1497366754035-f200968a6e72?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1521737711867-e3b97375f902?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1497366216548-37526070297c?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1522071820081-009f0129c71c?auto=format&fit=crop&w=1200&q=85",
  "https://images.unsplash.com/photo-1552664730-d307ca884978?auto=format&fit=crop&w=1200&q=85",
];
function jobImageUrl(job: Opportunity) {
  if (job.image_url?.trim()) return job.image_url.trim();
  const seed = Array.from(job.id || job.title).reduce((total, char) => total + char.charCodeAt(0), 0);
  return JOB_IMAGE_URLS[seed % JOB_IMAGE_URLS.length];
}
function opportunityKind(job: Opportunity) {
  return (job.opportunity_type || job.employment_type || "OPPORTUNITY").replace(/_/g, " ").toLowerCase();
}
function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    if (error.status === 401) return "Your session has expired. Sign in again to continue.";
    if (error.status === 403) return "You don’t have permission to access this information.";
    if (error.status === 404) return "This opportunity is no longer available.";
    if (error.status === 409) return "This action conflicts with the current application state. Refresh and try again.";
    if (error.status === 422) return error.message;
    return error.message;
  }
  return "We couldn’t connect to Kairos. Check your connection and try again.";
}

function CompanyMark({ name }: { name?: string | null }) {
  return <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-sm font-semibold tracking-wide text-slate-700 dark:text-slate-300">{companyInitials(name)}</div>;
}

function OpportunityCard({ job, selected, saved, onSelect, onToggleSave, stagger = 8 }: { job: Opportunity; selected: boolean; saved: boolean; onSelect: () => void; onToggleSave: (job: Opportunity) => void; stagger?: number }) {
  const company = job.company?.name || "Employer";
  const salary = salaryLabel(job);
  const skills = job.required_skills || [];
  const isInternship = opportunityKind(job).includes("internship");
  const deadline = job.application_deadline ? dateLabel(job.application_deadline) : null;\n  const recommendation = job.recommendation;\n  const matchTone = !recommendation ? "" : recommendation.match_percentage >= 80 ? "bg-emerald-600/15 text-emerald-800" : recommendation.match_percentage >= 65 ? "bg-blue-600/15 text-blue-800" : "bg-amber-500/20 text-amber-900";
  return (
    <article className={`group flex min-h-[5.75rem] min-w-0 items-center justify-between gap-4 rounded-2xl border border-white/50 bg-white/[0.28] p-3.5 shadow-[0_8px_28px_rgba(15,23,42,0.05)] transition-[transform,opacity,border-color] duration-150 ease-out hover:border-white/70 ${selected ? "bg-white/[0.76] ring-2 ring-emerald-500/50" : ""}`} style={{ "--stagger": stagger } as CSSProperties}>
      <Link to={`/jobs/${encodeURIComponent(job.id)}`} aria-label={`View ${job.title} at ${company}`} className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-slate-200">
        <img src={jobImageUrl(job)} alt="" loading="lazy" className="h-full w-full object-cover" onError={(event) => { event.currentTarget.src = JOB_IMAGE_URLS[0]; }} />
        <span className="absolute inset-0 flex items-center justify-center bg-slate-950/35 text-xs font-bold tracking-wide text-white">{companyInitials(company)}</span>
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <Link to={`/jobs/${encodeURIComponent(job.id)}`} onClick={onSelect} className="truncate text-[15px] font-semibold text-slate-900 underline-offset-4 hover:text-emerald-700 hover:underline dark:text-slate-100">{job.title}</Link>
          {isInternship && <span className="shrink-0 rounded-full bg-emerald-600/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-800">Internship</span>}
        </div>
        <p className="mt-1 truncate text-xs tabular-nums text-slate-600 dark:text-slate-400">{company}{job.location ? ` • ${job.location}` : ""}{job.work_mode ? ` (${job.work_mode.toLowerCase().replace(/_/g, " ")})` : ""}{salary ? ` • ${salary}` : ""}</p>
        <div className="mt-1.5 flex min-w-0 items-center gap-1.5 overflow-hidden">
          {skills.slice(0, 3).map((skill) => <Badge key={skill} variant="secondary" className="shrink-0 rounded-md px-2 py-0.5 text-[11px] font-normal">{skill}</Badge>)}
          {skills.length > 3 && <Badge variant="outline" className="shrink-0 rounded-md px-2 py-0.5 text-[11px] tabular-nums">+{skills.length - 3}</Badge>}
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end justify-between self-stretch whitespace-nowrap text-right">
        <div className="flex items-center gap-1.5">
          <Button type="button" variant="ghost" size="icon" className="size-7 rounded-lg" aria-label={saved ? `Remove ${job.title} from saved jobs` : `Save ${job.title}`} aria-pressed={saved} onClick={() => onToggleSave(job)}><Bookmark className={`size-3.5 ${saved ? "fill-current text-emerald-700" : ""}`} /></Button>
          <span className="text-[11px] tabular-nums text-slate-500">{deadline ? `Closes ${deadline}` : job.created_at ? `Posted ${dateLabel(job.created_at)}` : "Open"}</span>
        </div>
        <Button variant="ghost" size="sm" className="h-7 px-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-50" onClick={onSelect}>Details <ArrowUpRight className="size-3.5" /></Button>
      </div>
    </article>
  );
}

function DetailPanel({ job, account, appliedIds, saved, onApply, onToggleSave, applying }: {
  job: Opportunity; account: KairosAccount | null; appliedIds: Set<string>; saved: boolean;
  onApply: (job: Opportunity) => void; onToggleSave: (job: Opportunity) => void; applying: string | null;
}) {
  const company = job.company?.name || "Employer";
  const applied = appliedIds.has(job.id);
  const expired = isDeadlinePassed(job.application_deadline);
  const externalUrl = job.public_application_url;
  const canApply = account?.roles?.some((role) => role.toUpperCase() === "STUDENT");
  const validExternal = (() => {
    if (!externalUrl) return false;
    try { const parsed = new URL(externalUrl); return parsed.protocol === "https:" || parsed.protocol === "http:"; }
    catch { return false; }
  })();
  return (
    <div className="flex h-full min-h-full flex-col rounded-2xl border border-white/80 bg-white/[0.58] p-6 shadow-[0_12px_36px_rgba(15,23,42,0.08)]">
      <header className="flex items-start gap-3">
        <CompanyMark name={company} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-600 dark:text-slate-400">{company}</p>
          <h2 className="mt-1 text-xl font-bold leading-tight tracking-tight text-slate-950 dark:text-slate-100">{job.title}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 dark:text-slate-400">
            {job.location && <span>{job.location}</span>}
            {job.location && job.work_mode && <span aria-hidden="true">•</span>}
            {job.work_mode && <span className="capitalize">{job.work_mode.toLowerCase().replace(/_/g, " ")}</span>}
          </p>
        </div>
      </header>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Badge variant="secondary" className="capitalize">{opportunityKind(job)}</Badge>
        {job.lifecycle_status && <Badge variant="outline">{job.lifecycle_status.toLowerCase().replace(/_/g, " ")}</Badge>}
        {salaryLabel(job) && <Badge variant="outline" className="tabular-nums">{salaryLabel(job)}</Badge>}
      </div>
      <div className="mt-4 flex items-center gap-2.5">
        {validExternal && !expired ? (
          <a className="inline-flex min-h-10 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl bg-emerald-700 px-3 text-center text-sm font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2" href={externalUrl!} target="_blank" rel="noopener noreferrer">Apply on company website <ExternalLink className="size-4 shrink-0" /></a>
        ) : !account && !expired ? (
          <Button className="min-w-0 flex-1 bg-emerald-700 text-white hover:bg-emerald-800" onClick={() => window.location.assign("/auth/auth2/login")}>Sign in to apply</Button>
        ) : account && !canApply && !expired ? (
          <Button className="min-w-0 flex-1" disabled>Student account required</Button>
        ) : canApply && !validExternal && !applied && !expired ? (
          <Button className="min-w-0 flex-1 bg-emerald-700 text-white hover:bg-emerald-800" disabled={applying === job.id} onClick={() => onApply(job)}>{applying === job.id ? "Applying…" : "Apply through Kairos"}</Button>
        ) : applied ? (
          <Button variant="secondary" className="min-w-0 flex-1" onClick={() => window.location.assign("/jobs/applications")}><CheckCircle2 className="size-4" />Application submitted</Button>
        ) : expired ? (
          <Button className="min-w-0 flex-1" disabled>Application deadline passed</Button>
        ) : null}
        <Button type="button" variant="outline" className="shrink-0 border-white/80 bg-white/[0.74] hover:bg-white" aria-pressed={saved} onClick={() => onToggleSave(job)}><Bookmark className={`size-4 ${saved ? "fill-current text-emerald-700" : ""}`} />{saved ? "Saved" : "Save job"}</Button>
      </div>
      <section className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-white/60 bg-white/40 p-3.5">
        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase leading-4 tracking-wide text-slate-500">Application deadline</p><p className="mt-1 text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">{dateLabel(job.application_deadline) || "Not specified"}</p></div>
        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase leading-4 tracking-wide text-slate-500">Expected start</p><p className="mt-1 text-xs font-semibold tabular-nums text-slate-900 dark:text-slate-100">{dateLabel(job.starts_on) || "Not specified"}</p></div>
        <div className="min-w-0"><p className="text-[10px] font-semibold uppercase leading-4 tracking-wide text-slate-500">Department / team</p><p className="mt-1 line-clamp-2 text-xs font-semibold text-slate-900 dark:text-slate-100">{job.department || "Not specified"}</p></div>
      </section>
      {validExternal && canApply && <p className="mt-3 flex items-start gap-1.5 text-xs leading-5 text-slate-500"><ExternalLink className="mt-0.5 size-3.5 shrink-0" />You’ll leave Kairos to complete your application on the company website.</p>}
      {!validExternal && job.public_application_url && <p role="status" className="mt-3 text-xs text-amber-700">The stored external link is invalid. You can still apply through Kairos if eligible.</p>}
      {canApply && !externalUrl && !applied && !expired && <p className="mt-2 text-xs text-slate-500">Your application will be submitted to Kairos using the existing student application workflow.</p>}
      <div className="mt-5 space-y-5 border-t border-slate-900/10 pt-5 dark:border-white/10">
        <section><h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">About the role</h3><p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600 dark:text-slate-400">{job.description || job.summary || "The employer has not supplied a full description."}</p></section>
        {job.recommendation && <section className="mt-4 rounded-2xl border border-emerald-200/70 bg-emerald-50/60 p-4"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-slate-900">Why you match</h3><span className="rounded-full bg-emerald-700 px-2.5 py-1 text-xs font-bold tabular-nums text-white">{job.recommendation.match_percentage.toFixed(1)}% Match</span></div><p className="mt-2 text-xs text-slate-600">{job.recommendation.match_reason_summary}</p><div className="mt-3 grid grid-cols-3 gap-2">{Object.entries(job.recommendation.match_breakdown).filter(([key])=>key!=="weights").map(([key,value])=><div key={key} className="rounded-lg bg-white/70 p-2"><p className="text-[9px] uppercase text-slate-500">{key.replace(/_/g," ")}</p><p className="text-sm font-bold tabular-nums">{value}%</p></div>)}</div>{job.recommendation.exact_matched_skills.map(skill=><Badge key={skill.required} className="mr-1 mt-2 bg-emerald-700">{skill.required} ✓</Badge>)}{job.recommendation.semantic_matched_skills.map(skill=><Badge key={skill.required} variant="outline" className="mr-1 mt-2" title={`Matched via ${skill.matched_via}; semantic similarity ${Math.round(skill.similarity*100)}%`}>✦ {skill.matched_via} → {skill.required} {Math.round(skill.similarity*100)}%</Badge>)}{job.recommendation.missing_skills.length>0&&<p className="mt-3 text-xs text-amber-800">Skill gaps to build: {job.recommendation.missing_skills.join(", ")}</p>}</section>}
        {job.required_skills?.length ? <section><h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Required skills</h3><div className="mt-2 flex flex-wrap gap-1.5">{job.required_skills.map((skill) => <Badge variant="secondary" key={skill}>{skill}</Badge>)}</div></section> : null}
        {job.preferred_skills?.length ? <section><h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Preferred skills</h3><div className="mt-2 flex flex-wrap gap-1.5">{job.preferred_skills.map((skill) => <Badge variant="outline" key={skill}>{skill}</Badge>)}</div></section> : null}
        {job.education_requirements && <section><h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Education requirements</h3><p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{job.education_requirements}</p></section>}
        {(job.experience_min_years != null || job.experience_max_years != null) && <section><h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Experience</h3><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{job.experience_min_years ?? 0}{job.experience_max_years != null ? `–${job.experience_max_years}` : "+"} years</p></section>}
      </div>
      <div className="mt-auto pt-4"><p className="rounded-[18px] border border-white/70 bg-white/[0.55] px-4 py-3 text-xs leading-5 text-slate-700">Public listings are sourced from Kairos. Campus-linked opportunities are kept in the eligible campus recruitment workflow.</p></div>
    </div>
  );
}

export default function JobsHubPage() {
  const { account } = useAuth();
  const routeLocation = useLocation();
  const [params, setParams] = useSearchParams();
  const initialJobId = useRef(params.get("job") || "");
  const [deepLinkedJob, setDeepLinkedJob] = useState<Opportunity | null>(null);
  const [deepLinkError, setDeepLinkError] = useState("");
  const [providerStatus, setProviderStatus] = useState<{ status: string; message: string; website_url: string; documentation_url: string } | null>(null);
  const [source, setSource] = useState<JobSource>(params.get("source") === "hiringcafe" || params.get("source") === "kairos" ? params.get("source") as JobSource : "all");
  const [query, setQuery] = useState(params.get("q") || "");
  const [queryInput, setQueryInput] = useState(params.get("q") || "");
  const [location, setLocation] = useState(params.get("location") || "");
  const [locationInput, setLocationInput] = useState(params.get("location") || "");
  const [kind, setKind] = useState(params.get("opportunity_type") || "");
  const [mode, setMode] = useState(params.get("work_mode") || "");
  const [employmentType, setEmploymentType] = useState(params.get("employment_type") || "");
  const [sortBy, setSortBy] = useState(params.get("sort_by") || "newest");
  const [postedWithinDays, setPostedWithinDays] = useState(params.get("posted_within_days") || "");
  const [offset, setOffset] = useState(Number(params.get("offset") || 0));
  const [result, setResult] = useState<PageResult>({ items: [], limit: PAGE_SIZE, offset: 0 });
  const [selectedId, setSelectedId] = useState(params.get("job") || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [applying, setApplying] = useState<string | null>(null);
  const [applicationError, setApplicationError] = useState("");
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  const [applicationLoading, setApplicationLoading] = useState(false);
  const [applications, setApplications] = useState<Application[]>([]);
  const [savedJobs, setSavedJobs] = useState<Opportunity[]>([]);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [savedLoading, setSavedLoading] = useState(false);
  const [campusDrives, setCampusDrives] = useState<CampusDrive[]>([]);
  const [selectedCampusDrive, setSelectedCampusDrive] = useState<CampusDrive | null>(null);
  const [campusOpportunities, setCampusOpportunities] = useState<CampusOpportunity[]>([]);
  const [recommended, setRecommended] = useState<Recommendation[]>([]);
  const [recommendationsLoading, setRecommendationsLoading] = useState(false);
  const [recommendationsError, setRecommendationsError] = useState("");
  const [recommendedOnly, setRecommendedOnly] = useState(false);

  const navigate = useNavigate();
  const isStudent = Boolean(account?.roles?.some((role) => role.toUpperCase() === "STUDENT"));
  const isApplicationsPage = routeLocation.pathname === "/jobs/applications";
  const isCampusPage = routeLocation.pathname === "/jobs/campus";
  const isSavedPage = routeLocation.pathname === "/jobs/saved";

  useEffect(() => {
    let active = true;
    apiRequest<{ items: Array<{ id: string; status: string; message?: string; website_url?: string; documentation_url?: string }> }>("/jobs/providers")
      .then((response) => {
        if (!active) return;
        const provider = response.items.find((item) => item.id === "hiringcafe");
        if (provider) setProviderStatus({
          status: provider.status,
          message: provider.message || "HiringCafe availability is not confirmed.",
          website_url: provider.website_url || "https://hiringcafe.com/",
          documentation_url: provider.documentation_url || "https://hiringcafe.com/documentation/hiringcafe-chatgpt-app",
        });
      })
      .catch(() => {
        if (active) setProviderStatus({
          status: "unknown",
          message: "Kairos could not verify HiringCafe provider status. Live search remains disabled.",
          website_url: "https://hiringcafe.com/",
          documentation_url: "https://hiringcafe.com/documentation/hiringcafe-chatgpt-app",
        });
      });
    return () => { active = false; };
  }, []);

  const loadJobs = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    if (source === "hiringcafe") {
      setResult({ items: [], limit: PAGE_SIZE, offset: 0, hasMore: false });
      setSelectedId("");
      setLoading(false);
      return;
    }
    const search = new URLSearchParams();
    if (query.trim()) search.set("q", query.trim());
    if (location.trim()) search.set("location", location.trim());
    if (kind) search.set("opportunity_type", kind);
    if (mode) search.set("work_mode", mode);
    if (employmentType) search.set("employment_type", employmentType);
    if (sortBy) search.set("sort_by", sortBy);
    if (postedWithinDays) search.set("posted_within_days", postedWithinDays);
    search.set("limit", String(PAGE_SIZE + 1));
    search.set("offset", String(offset));
    try {
      const data = await apiRequest<PageResult>(`/jobs?${search.toString()}`, { signal });
      const visibleItems = data.items.slice(0, PAGE_SIZE);
      setResult({ ...data, items: visibleItems, hasMore: data.items.length > PAGE_SIZE });
      setSelectedId((current) => {
        if (current && visibleItems.some((item) => item.id === current)) return current;
        if (current && current === initialJobId.current) return current;
        return visibleItems[0]?.id || "";
      });
    } catch (err) {
      if (signal?.aborted) return;
      setError(errorMessage(err));
      setResult({ items: [], limit: PAGE_SIZE, offset });
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [query, location, kind, mode, employmentType, sortBy, postedWithinDays, offset, source]);

  useEffect(() => {
    if (isApplicationsPage || isCampusPage || isSavedPage) return;
    const controller = new AbortController();
    void loadJobs(controller.signal);
    return () => controller.abort();
  }, [loadJobs, isApplicationsPage, isCampusPage, isSavedPage]);

  useEffect(() => {
    const next = new URLSearchParams();
    if (source !== "all") next.set("source", source);
    if (query.trim()) next.set("q", query.trim());
    if (location.trim()) next.set("location", location.trim());
    if (kind) next.set("opportunity_type", kind);
    if (mode) next.set("work_mode", mode);
    if (employmentType) next.set("employment_type", employmentType);
    if (sortBy !== "newest") next.set("sort_by", sortBy);
    if (postedWithinDays) next.set("posted_within_days", postedWithinDays);
    if (offset) next.set("offset", String(offset));
    if (selectedId) next.set("job", selectedId);
    if (next.toString() !== params.toString()) setParams(next, { replace: true });
  }, [source, query, location, kind, mode, employmentType, sortBy, postedWithinDays, offset, selectedId, params, setParams]);

  useEffect(() => {
    if (!isStudent) return;
    let active = true;
    apiRequest<{ items: Application[] }>("/modules/internships/applications/me")
      .then((data) => {
        if (!active) return;
        const items = (data.items || []).map((item) => item.opportunity?.company_name
          ? { ...item, opportunity: { ...item.opportunity, company: { name: item.opportunity.company_name } } }
          : item);
        setApplications(items);
        setAppliedIds(new Set(items.map((item) => item.opportunity_id || item.opportunity?.id).filter((id): id is string => Boolean(id))));
      })
      .catch(() => { /* Discovery remains available if application history is temporarily unavailable. */ });
    return () => { active = false; };
  }, [isStudent]);

  useEffect(() => {
    if (!isStudent) {
      setSavedJobs([]);
      setSavedIds(new Set());
      return;
    }
    const controller = new AbortController();
    setSavedLoading(true);
    apiRequest<{ items: Opportunity[] }>("/students/saved-jobs", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const items = data.items || [];
        setSavedJobs(items);
        setSavedIds(new Set(items.map((item) => item.id)));
      })
      .catch((err) => {
        if (!controller.signal.aborted && isSavedPage) setApplicationError(errorMessage(err));
      })
      .finally(() => { if (!controller.signal.aborted) setSavedLoading(false); });
    return () => controller.abort();
  }, [isStudent, isSavedPage]);

  const toggleSavedJob = async (job: Opportunity) => {
    if (!account) {
      navigate("/auth/auth2/login");
      return;
    }
    if (!isStudent) {
      setApplicationError("Saved jobs are available to student accounts.");
      return;
    }
    const wasSaved = savedIds.has(job.id);
    setApplicationError("");
    try {
      await apiRequest(`/students/saved-jobs/${encodeURIComponent(job.id)}`, { method: wasSaved ? "DELETE" : "POST" });
      setSavedIds((current) => {
        const next = new Set(current);
        if (wasSaved) next.delete(job.id); else next.add(job.id);
        return next;
      });
      setSavedJobs((current) => wasSaved ? current.filter((item) => item.id !== job.id) : [job, ...current.filter((item) => item.id !== job.id)]);
    } catch (err) {
      setApplicationError(errorMessage(err));
    }
  };

  useEffect(() => {
    const requestedId = params.get("job");
    if (!requestedId || result.items.some((item) => item.id === requestedId)) {
      setDeepLinkedJob(null);
      setDeepLinkError("");
      return;
    }
    const controller = new AbortController();
    setDeepLinkError("");
    apiRequest<Opportunity>(`/jobs/${encodeURIComponent(requestedId)}`, { signal: controller.signal })
      .then((job) => {
        if (controller.signal.aborted) return;
        setDeepLinkedJob(job);
      })
      .catch((err) => {
        if (!controller.signal.aborted) {
          setDeepLinkedJob(null);
          setDeepLinkError(errorMessage(err));
        }
      });
    return () => controller.abort();
  }, [params, result.items]);

  const selected = useMemo(
    () => result.items.find((job) => job.id === selectedId) || (deepLinkedJob?.id === selectedId ? deepLinkedJob : null),
    [visibleJobs, selectedId, deepLinkedJob],
  );

  const apply = async (job: Opportunity) => {
    setApplying(job.id);
    setApplicationError("");
    try {
      await apiRequest(`/modules/internships/opportunities/${encodeURIComponent(job.id)}/applications`, { method: "POST" });
      setAppliedIds((current) => new Set(current).add(job.id));
      setApplications((current) => [{ id: `pending-refresh-${job.id}`, opportunity_id: job.id, status: "APPLIED", applied_at: new Date().toISOString(), opportunity: job }, ...current]);
    } catch (err) {
      setApplicationError(errorMessage(err));
    } finally {
      setApplying(null);
    }
  };

  useEffect(() => {
    if (!isApplicationsPage || !isStudent) return;
    const controller = new AbortController();
    setApplicationLoading(true);
    apiRequest<{ items: Application[] }>("/modules/internships/applications/me", { signal: controller.signal })
      .then((data) => {
        const items = (data.items || []).map((item) => item.opportunity?.company_name
          ? { ...item, opportunity: { ...item.opportunity, company: { name: item.opportunity.company_name } } }
          : item);
        setApplications(items);
        setAppliedIds(new Set(items.map((item) => item.opportunity_id || item.opportunity?.id).filter((id): id is string => Boolean(id))));
      })
      .catch((err) => { if (!controller.signal.aborted) setApplicationError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setApplicationLoading(false); });
    return () => controller.abort();
  }, [isApplicationsPage, isStudent]);

  useEffect(() => {
    if (!isCampusPage || !isStudent) return;
    const controller = new AbortController();
    setApplicationLoading(true);
    setApplicationError("");
    apiRequest<{ items: CampusDrive[] }>("/students/recruitment-drives", { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        setCampusDrives(data.items || []);
        setSelectedCampusDrive(null);
        setCampusOpportunities([]);
      })
      .catch((err) => { if (!controller.signal.aborted) setApplicationError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setApplicationLoading(false); });
    return () => controller.abort();
  }, [isCampusPage, isStudent]);

  useEffect(() => {
    if (!isCampusPage || !isStudent || !selectedCampusDrive) {
      setCampusOpportunities([]);
      return;
    }
    const controller = new AbortController();
    setApplicationLoading(true);
    setApplicationError("");
    apiRequest<{ items: Array<Record<string, unknown>> }>(`/students/recruitment-drives/${encodeURIComponent(selectedCampusDrive.id)}/opportunities`, { signal: controller.signal })
      .then((data) => {
        if (controller.signal.aborted) return;
        const rows = data.items || [];
        setCampusOpportunities(rows.map((row) => ({
          id: String(row.id),
          title: String(row.title || "Campus opportunity"),
          summary: typeof row.summary === "string" ? row.summary : null,
          description: typeof row.description === "string" ? row.description : null,
          location: typeof row.location === "string" ? row.location : null,
          application_deadline: typeof row.application_deadline === "string" ? row.application_deadline : null,
          opportunity_type: typeof row.opportunity_type === "string" ? row.opportunity_type : null,
          employment_type: typeof row.employment_type === "string" ? row.employment_type : null,
          work_mode: typeof row.work_mode === "string" ? row.work_mode : null,
          company: typeof row.company === "string" ? { name: row.company } : null,
          eligibility: row.eligibility as CampusOpportunity["eligibility"],
        })));
      })
      .catch((err) => { if (!controller.signal.aborted) setApplicationError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setApplicationLoading(false); });
    return () => controller.abort();
  }, [isCampusPage, isStudent, selectedCampusDrive]);

  const clearFilters = () => { setQuery(""); setQueryInput(""); setLocation(""); setLocationInput(""); setKind(""); setMode(""); setEmploymentType(""); setSortBy("newest"); setPostedWithinDays(""); setOffset(0); };
  const runSearch = (event: FormEvent) => {
    event.preventDefault();
    const nextQuery = queryInput.trim();
    const nextLocation = locationInput.trim();
    const unchanged = nextQuery === query && nextLocation === location && offset === 0;
    setQuery(nextQuery);
    setLocation(nextLocation);
    setOffset(0);
    if (unchanged) void loadJobs();
  };

  if ((isApplicationsPage || isCampusPage || isSavedPage) && !isStudent) {
    return <div className="mx-auto max-w-3xl py-16 text-center"><CircleAlert className="mx-auto size-8 text-slate-400 dark:text-slate-500" /><h1 className="mt-4 text-xl font-semibold">Student access required</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">This workspace is available only to authenticated student accounts.</p><Button className="mt-5" onClick={() => window.location.assign("/jobs")}>Explore opportunities</Button></div>;
  }

  if (isSavedPage) {
    return <main className="mx-auto max-w-5xl space-y-5 py-2 animate-fade-up" style={{"--stagger": 1} as CSSProperties}>
      <div><Link to="/jobs" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Back to opportunities</Link><h1 className="mt-3 text-3xl font-semibold tracking-tight">Saved jobs</h1><p className="mt-2 text-sm text-muted-foreground">Your saved Kairos opportunities, available across sessions.</p></div>
      {applicationError && <div role="alert" className="rounded-xl border border-destructive/25 bg-destructive/5 p-4 text-sm text-destructive">{applicationError}<Button variant="link" size="sm" onClick={() => { setApplicationError(""); setSavedLoading(true); apiRequest<{items: Opportunity[]}>("/students/saved-jobs").then(data => { setSavedJobs(data.items || []); setSavedIds(new Set((data.items || []).map(item => item.id))); }).catch(err => setApplicationError(errorMessage(err))).finally(() => setSavedLoading(false)); }}>Retry</Button></div>}
      {savedLoading ? <div aria-label="Loading saved jobs" className="space-y-3">{[1,2,3].map(n => <div key={n} className="h-32 animate-pulse rounded-xl border border-border bg-muted/50" />)}</div>
        : savedJobs.length === 0 ? <Card className="border-dashed"><CardContent className="flex flex-col items-center py-14 text-center"><Bookmark className="size-8 text-muted-foreground" /><h2 className="mt-4 font-semibold">No saved jobs yet</h2><p className="mt-2 max-w-md text-sm text-muted-foreground">Save a promising role from discovery and it will be waiting here when you return.</p><Button className="mt-5" onClick={() => navigate("/jobs")}>Explore jobs</Button></CardContent></Card>
        : <div className="space-y-3 [content-visibility:auto] [contain-intrinsic-size:0_72px]">{savedJobs.map(job => <OpportunityCard key={job.id} job={job} selected={job.id === selectedId} saved={true} onSelect={() => navigate(`/jobs/${encodeURIComponent(job.id)}`)} onToggleSave={toggleSavedJob} />)}</div>}
    </main>;
  }

  if (isCampusPage) {
    return <main className="mx-auto max-w-6xl space-y-6 py-2 animate-fade-up" style={{"--stagger": 1} as CSSProperties}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/jobs" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100"><ArrowLeft className="size-4" /> Back to opportunities</Link>
          <h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">Campus recruitment</h1>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{selectedCampusDrive ? selectedCampusDrive.name : "Recruitment drives matched to your verified academic eligibility."}</p>
        </div>
        {selectedCampusDrive && <Button variant="outline" onClick={() => { setSelectedCampusDrive(null); setCampusOpportunities([]); setApplicationError(""); }}><ArrowLeft className="size-4" /> All eligible drives</Button>}
      </div>
      {applicationError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><CircleAlert className="mt-0.5 size-4 shrink-0" />{applicationError}</div>}
      {applicationLoading ? <div aria-label="Loading campus recruitment" className="grid gap-3">{[1,2,3].map((n) => <div key={n} className="h-28 animate-pulse rounded-2xl border bg-slate-100 dark:bg-slate-900" />)}</div>
        : selectedCampusDrive ? campusOpportunities.length === 0 ? <Card className="border-dashed"><CardContent className="flex flex-col items-center py-14 text-center"><BriefcaseBusiness className="size-9 text-slate-300 dark:text-slate-600" /><h2 className="mt-4 font-semibold text-slate-900 dark:text-slate-100">No eligible opportunities in this drive</h2><p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">The drive is eligible for your academic profile, but no currently available opportunities were returned.</p></CardContent></Card>
        : <div className="grid gap-3 [content-visibility:auto] [contain-intrinsic-size:0_72px]">{campusOpportunities.map((job) => {
          const applied = appliedIds.has(job.id);
          const expired = isDeadlinePassed(job.application_deadline);
          return <Card key={job.id} className="border-slate-200 dark:border-slate-800"><CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-start">
            <CompanyMark name={job.company?.name} />
            <div className="min-w-0 flex-1"><h2 className="font-semibold text-slate-900 dark:text-slate-100">{job.title}</h2><p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{job.company?.name || "Participating employer"}{job.location ? ` · ${job.location}` : ""}</p><p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-400">{job.summary || job.description || "No additional description was provided."}</p><div className="mt-3 flex flex-wrap gap-2">{job.opportunity_type && <Badge variant="secondary">{opportunityKind(job)}</Badge>}{job.work_mode && <Badge variant="outline">{job.work_mode.toLowerCase()}</Badge>}{job.application_deadline && <Badge variant="outline">Closes {dateLabel(job.application_deadline)}</Badge>}</div></div>
            <div className="sm:pt-1">{applied ? <Badge variant="secondary" className="whitespace-nowrap"><CheckCircle2 className="mr-1 size-3.5" /> Applied</Badge> : expired ? <Button disabled>Deadline passed</Button> : <Button disabled={applying === job.id} onClick={() => void apply(job)} className="whitespace-nowrap bg-teal-700 text-white hover:bg-teal-800">{applying === job.id ? "Applying…" : "Apply through Kairos"}</Button>}</div>
          </CardContent></Card>;
        })}</div>
        : campusDrives.length === 0 ? <Card className="border-dashed"><CardContent className="flex flex-col items-center py-14 text-center"><Users className="size-9 text-slate-300 dark:text-slate-600" /><h2 className="mt-4 font-semibold text-slate-900 dark:text-slate-100">No eligible campus drives</h2><p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">There are no active recruitment drives matching your verified academic profile right now.</p></CardContent></Card>
        : <div className="grid gap-3 md:grid-cols-2 [content-visibility:auto] [contain-intrinsic-size:0_72px]">{campusDrives.map((drive) => <Card key={drive.id} className="border-slate-200 dark:border-slate-800 transition hover:border-teal-300"><CardContent className="flex h-full flex-col p-5"><div className="flex items-start justify-between gap-3"><div className="flex size-11 items-center justify-center rounded-xl bg-teal-50 text-teal-800"><Building2 className="size-5" /></div><Badge variant="outline">{drive.status.replace(/_/g, " ")}</Badge></div><h2 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">{drive.name}</h2><p className="mt-2 flex-1 text-sm leading-6 text-slate-600 dark:text-slate-400">{drive.description || "View eligible roles available through this campus drive."}</p><div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500 dark:text-slate-400">{drive.starts_on && <span>Starts {dateLabel(drive.starts_on)}</span>}{drive.ends_on && <span>Ends {dateLabel(drive.ends_on)}</span>}</div><Button className="mt-5 bg-teal-700 text-white hover:bg-teal-800" onClick={() => { setApplicationError(""); setSelectedCampusDrive(drive); }}>View eligible opportunities <ArrowUpRight className="size-4" /></Button></CardContent></Card>)}</div>}
    </main>;
  }

  if (isApplicationsPage) {
    return <main className="mx-auto max-w-6xl space-y-6 py-2">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><Link to="/jobs" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100"><ArrowLeft className="size-4" /> Back to opportunities</Link><h1 className="mt-3 text-3xl font-semibold tracking-tight text-slate-950 dark:text-slate-100">My applications</h1><p className="mt-2 text-sm text-slate-600 dark:text-slate-400">Keep track of the opportunities you’ve applied to and their current status.</p></div>
        <Badge variant="outline">{applications.length} records loaded</Badge>
      </div>
      {applicationError && <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><CircleAlert className="mt-0.5 size-4 shrink-0" />{applicationError}</div>}
      {applicationLoading ? <div className="grid gap-3">{[1,2,3].map((n) => <div key={n} className="h-28 animate-pulse rounded-2xl border bg-slate-100 dark:bg-slate-900" />)}</div>
        : applications.length === 0 ? <Card className="border-dashed"><CardContent className="flex flex-col items-center py-14 text-center"><BriefcaseBusiness className="size-9 text-slate-300 dark:text-slate-600" /><h2 className="mt-4 font-semibold text-slate-900 dark:text-slate-100">Your application journey starts here</h2><p className="mt-2 max-w-md text-sm leading-6 text-slate-500 dark:text-slate-400">When you apply to an opportunity through Kairos, its current status will appear here.</p><Button className="mt-5" onClick={() => navigate("/jobs")}>Explore opportunities</Button></CardContent></Card>
        : <div className="grid gap-3 [content-visibility:auto] [contain-intrinsic-size:0_72px]">{applications.map((app) => <Card key={app.id} className="border-slate-200 dark:border-slate-800"><CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center"><CompanyMark name={app.opportunity?.company?.name || app.opportunity?.company_name} /><div className="min-w-0 flex-1"><h2 className="font-semibold text-slate-900 dark:text-slate-100">{app.opportunity?.title || "Opportunity"}</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{app.opportunity?.company?.name || app.opportunity?.company_name || "Employer"}{app.opportunity?.location ? ` · ${app.opportunity.location}` : ""}</p><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Applied · {dateLabel(app.applied_at) || "Date not supplied"}</p></div><Badge variant="outline" className="w-fit">{app.status.replace(/_/g, " ")}</Badge></CardContent></Card>)}</div>}
    </main>;
  }

  return <main className="mx-auto flex h-[calc(100vh-1.5rem)] max-w-[1440px] flex-col gap-3 overflow-hidden py-1">
    <section className="apple-glass animate-fade-up shrink-0 space-y-1 rounded-[26px] p-5" style={{"--stagger": 1} as CSSProperties}>
      <h1 className="text-2xl font-semibold tracking-tight text-slate-950 dark:text-slate-100 sm:text-[28px]">Find your next opportunity</h1>
      <p className="text-sm leading-6 text-muted-foreground">Explore internships, graduate roles, and jobs that fit your goals.</p>
      <form onSubmit={runSearch} className="mt-4 grid gap-2 rounded-[20px] border border-white/80 bg-white/75 p-2 shadow-sm sm:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_auto]">
        <label className="flex min-w-0 items-center gap-2 px-2"><Search className="size-4 shrink-0 text-slate-400 dark:text-slate-500" /><span className="sr-only">Search title, skill, or company</span><Input aria-label="Search title, skill, or company" className="h-9 border-0 px-0 shadow-none focus-visible:ring-0" placeholder="Role, skill, or company" disabled={source === "hiringcafe"} value={queryInput} onChange={(event) => setQueryInput(event.target.value)} /></label>
        <label className="flex min-w-0 items-center gap-2 px-2 sm:border-l sm:border-slate-200 dark:border-slate-800"><MapPin className="size-4 shrink-0 text-slate-400 dark:text-slate-500" /><span className="sr-only">Location</span><Input aria-label="Location" className="h-9 border-0 px-0 shadow-none focus-visible:ring-0" placeholder="City or remote" disabled={source === "hiringcafe"} value={locationInput} onChange={(event) => setLocationInput(event.target.value)} /></label>
        <div className="flex gap-1">
          {(queryInput || locationInput) && <Button type="button" variant="ghost" className="h-9 px-3" aria-label="Clear search fields" onClick={() => { setQueryInput(""); setLocationInput(""); setQuery(""); setLocation(""); setOffset(0); }}><X className="size-4" /><span className="sm:hidden">Clear</span></Button>}
          <Button type="submit" disabled={source === "hiringcafe"} className="h-10 rounded-[14px] bg-slate-900 px-5 text-white hover:bg-slate-800"><Search className="size-4" /> Search</Button>
        </div>
      </form>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-[18px] border border-white/50 bg-white/[0.28] px-4 py-3">
        <p className="text-xs text-muted-foreground">Native Kairos listings remain available. HiringCafe live import is pending an approved production API/feed.</p>
        <a href="https://hiringcafe.com/" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border bg-background px-3 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><ExternalLink className="size-4" /> Explore HiringCafe <span className="sr-only">(opens in a new tab)</span></a>
      </div>
    </section>

    <header className="apple-glass flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/[0.28] px-3 py-2.5">
      <div className="flex min-w-0 flex-wrap items-center gap-1">
        <span className="px-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Source</span>
        <Button size="sm" variant={source === "all" ? "secondary" : "ghost"} className="h-8 rounded-full px-3" aria-pressed={source === "all"} onClick={() => { setSource("all"); setOffset(0); }}>All opportunities</Button>
        <Button size="sm" variant={source === "kairos" ? "secondary" : "ghost"} className="h-8 rounded-full px-3" aria-pressed={source === "kairos"} onClick={() => { setSource("kairos"); setOffset(0); }}>Kairos</Button>
        <Button size="sm" variant={source === "hiringcafe" ? "secondary" : "ghost"} className="h-8 rounded-full px-3" aria-pressed={source === "hiringcafe"} onClick={() => { setSource("hiringcafe"); setOffset(0); }}>HiringCafe <Badge variant="outline" className="ml-1 px-1.5 py-0 text-[9px] text-slate-500">Unavailable</Badge></Button>
        <span className="mx-1 hidden h-5 w-px bg-slate-200 sm:block" />
        <Button size="sm" variant={recommendedOnly?"secondary":"ghost"} className="h-8 rounded-full px-3 text-xs" aria-pressed={recommendedOnly} onClick={()=>setRecommendedOnly(v=>!v)}><Award className="size-3.5"/> Recommended for you</Button><span aria-current="page" className="inline-flex h-8 items-center gap-1.5 rounded-full bg-white/[0.74] px-3 text-xs font-semibold text-slate-900 shadow-sm"><Search className="size-3.5" /> Explore</span>
        {isStudent && <Button size="sm" variant="ghost" className="h-8 rounded-full px-3 text-xs" onClick={() => navigate("/jobs/saved")}><Bookmark className="size-3.5" /> Saved{savedIds.size ? ` · ${savedIds.size}` : ""}</Button>}
        {isStudent && <Button size="sm" variant="ghost" className="h-8 rounded-full px-3 text-xs" onClick={() => navigate("/jobs/applications")}><CheckCircle2 className="size-3.5" /> Applications</Button>}
        {isStudent && <Button size="sm" variant="ghost" className="h-8 rounded-full px-3 text-xs" onClick={() => navigate("/jobs/campus")}><Users className="size-3.5" /> Campus</Button>}
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {account ? <Button size="sm" variant="ghost" className="h-8 rounded-full px-3 text-xs" onClick={() => navigate("/")}>Back to workspace <ArrowUpRight className="size-3.5" /></Button> : <Button size="sm" variant="outline" className="h-8 rounded-full px-3 text-xs" onClick={() => window.location.assign("/auth/auth2/login")}>Sign in</Button>}
      </div>
    </header>

    {source === "hiringcafe" ? <Card className="border-dashed"><CardContent className="flex flex-col items-start gap-3 p-6 sm:p-8">
      <Badge variant="outline">Provider disabled</Badge>
      <h2 className="text-xl font-semibold">HiringCafe live search isn’t connected yet</h2>
      <p className="max-w-3xl text-sm leading-6 text-muted-foreground">{providerStatus?.message || "Checking provider availability…"} No sample or fabricated listings are shown.</p>
      <div className="flex flex-wrap gap-2"><a className="inline-flex min-h-9 items-center justify-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90" href={providerStatus?.website_url || "https://hiringcafe.com/"} target="_blank" rel="noopener noreferrer">Search HiringCafe directly <ExternalLink className="size-4" /></a><Button variant="outline" onClick={() => setSource("all")}>Return to all opportunities</Button><a className="inline-flex min-h-9 items-center rounded-md px-3 text-sm underline underline-offset-4" href={providerStatus?.documentation_url || "https://hiringcafe.com/documentation/hiringcafe-chatgpt-app"} target="_blank" rel="noopener noreferrer">Integration documentation</a></div>
      <p className="text-xs text-muted-foreground">Native Kairos jobs, saved jobs, and application tracking continue to work independently.</p>
    </CardContent></Card> : <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-hidden lg:grid-cols-12">
      <section className="apple-glass animate-fade-up h-full min-h-0 min-w-0 space-y-3 overflow-y-auto overscroll-contain rounded-2xl border border-white/70 bg-white/[0.58] p-4 pr-3 backdrop-blur-[14px] lg:col-span-6 xl:col-span-6" style={{"--stagger": 6} as CSSProperties}>
        <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-base font-semibold text-slate-950 dark:text-slate-100">{recommendedOnly?"Recommended for you · Top 5":"Open opportunities"}</h2><p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{loading ? "Loading results…" : `${result.items.length ? `${result.offset + 1}–${result.offset + result.items.length}` : "0"} shown · ${result.hasMore ? "more available" : "end of results"}`}</p></div><Button variant="ghost" size="sm" onClick={() => void loadJobs()} disabled={loading}><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Refresh</Button></div>

        <div className="rounded-xl border border-white/50 bg-white/[0.28] p-3">
          <div className="mb-2 flex items-center justify-between gap-2"><span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600"><SlidersHorizontal className="size-3.5" /> Filters</span>{(query || location || kind || mode || employmentType || postedWithinDays || sortBy !== "newest") && <Button type="button" variant="ghost" size="sm" className="h-6 px-2 text-[11px] text-emerald-700" onClick={clearFilters}>Reset <X className="size-3" /></Button>}</div>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
            <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600">Opportunity type<select aria-label="Opportunity type" className="h-9 w-full min-w-0 rounded-lg border border-white/80 bg-white/[0.74] px-2 text-xs font-normal text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15" value={kind} onChange={(event) => { setKind(event.target.value); setOffset(0); }}>{TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600">Workplace<select aria-label="Workplace arrangement" className="h-9 w-full min-w-0 rounded-lg border border-white/80 bg-white/[0.74] px-2 text-xs font-normal text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15" value={mode} onChange={(event) => { setMode(event.target.value); setOffset(0); }}>{MODES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600">Employment<select aria-label="Employment type" className="h-9 w-full min-w-0 rounded-lg border border-white/80 bg-white/[0.74] px-2 text-xs font-normal text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15" value={employmentType} onChange={(event) => { setEmploymentType(event.target.value); setOffset(0); }}>{EMPLOYMENT_TYPES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600">Posted<select aria-label="Posted within" className="h-9 w-full min-w-0 rounded-lg border border-white/80 bg-white/[0.74] px-2 text-xs font-normal text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15" value={postedWithinDays} onChange={(event) => { setPostedWithinDays(event.target.value); setOffset(0); }}>{POSTED_WINDOWS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
            <label className="min-w-0 space-y-1 text-[10px] font-medium text-slate-600">Sort by<select aria-label="Sort jobs" className="h-9 w-full min-w-0 rounded-lg border border-white/80 bg-white/[0.74] px-2 text-xs font-normal text-slate-800 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/15" value={sortBy} onChange={(event) => { setSortBy(event.target.value); setOffset(0); }}><option value="newest">Newest</option><option value="relevance">Relevance</option></select></label>
          </div>
        </div>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800"><div className="flex items-start gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0" /><div className="flex-1">{error}<div className="mt-3"><Button size="sm" variant="outline" onClick={() => void loadJobs()}>Try again</Button></div></div></div></div>}
        {applicationError && <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{applicationError}<button className="ml-2 underline" onClick={() => setApplicationError("")}>Dismiss</button></div>}
        {recommendedOnly && recommendationsError && <p role="alert" className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">{recommendationsError}</p>}\n        {recommendedOnly && recommendationsLoading ? <div aria-label="Loading recommendations" className="space-y-3">{[1,2,3].map(n=><div key={n} className="h-20 animate-pulse rounded-xl bg-slate-100"/>)}</div>\n        : recommendedOnly && recommendedJobs.length===0 ? <Card className="border-dashed"><CardContent className="p-6 text-center"><Award className="mx-auto size-8 text-slate-400"/><h3 className="mt-3 font-semibold">No recommendations yet</h3><p className="mt-1 text-sm text-muted-foreground">Add skills, projects or certifications to your student profile.</p></CardContent></Card>\n        : recommendedOnly ? <div className="flex flex-col gap-2.5">{recommendedJobs.map((job,index)=><OpportunityCard key={job.id} job={job} stagger={8+index} selected={job.id===selectedId} saved={savedIds.has(job.id)} onToggleSave={toggleSavedJob} onSelect={()=>setSelectedId(job.id)}/>)}</div>\n        : loading ? <div aria-label="Loading opportunities" className="space-y-3">{[1,2,3].map((n) => <div key={n} className="h-48 animate-pulse rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900" />)}</div>
          : !error && result.items.length === 0 ? <Card className="border-dashed"><CardContent className="flex flex-col items-center py-12 text-center"><BriefcaseBusiness className="size-9 text-slate-300 dark:text-slate-600" /><h3 className="mt-4 font-semibold text-slate-900 dark:text-slate-100">No opportunities found</h3><p className="mt-2 max-w-sm text-sm leading-6 text-slate-500 dark:text-slate-400">Try a different keyword or clear some filters to see more opportunities.</p><Button variant="outline" className="mt-4" onClick={clearFilters}>Clear filters</Button></CardContent></Card>
          : <div className="flex flex-col gap-2.5 [content-visibility:auto] [contain-intrinsic-size:0_92px]">{result.items.map((job, index) => <OpportunityCard key={job.id} job={job} stagger={8 + index} selected={job.id === selectedId} saved={savedIds.has(job.id)} onToggleSave={toggleSavedJob} onSelect={() => { setSelectedId(job.id); if (window.matchMedia("(max-width: 1279px)").matches) navigate(`/jobs/${encodeURIComponent(job.id)}`); }} />)}</div>}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-slate-800 pt-4">
          <span className="text-xs text-slate-500 dark:text-slate-400">Page size {PAGE_SIZE}</span>
          <div className="flex gap-2"><Button variant="outline" size="sm" disabled={offset <= 0 || loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}><ChevronLeft className="size-4" /> Previous</Button><Button variant="outline" size="sm" disabled={loading || !result.hasMore} onClick={() => setOffset(offset + PAGE_SIZE)}>Next <ChevronRight className="size-4" /></Button></div>
        </div>
      </section>

      <aside className="hidden h-full min-h-0 min-w-0 overflow-y-auto overscroll-contain pr-1 lg:col-span-6 lg:block xl:col-span-6 animate-fade-up" style={{"--stagger": 7} as CSSProperties}>
        <div className="h-full min-h-full">
          {selected && !error ? <DetailPanel job={selected} account={account} appliedIds={appliedIds} saved={savedIds.has(selected.id)} onApply={apply} onToggleSave={toggleSavedJob} applying={applying} />
            : deepLinkError ? <div role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-5 text-sm text-amber-900">{deepLinkError}</div>
            : <div className="apple-glass flex min-h-64 flex-col items-center justify-center rounded-[26px] p-8 text-center"><BriefcaseBusiness className="size-8 text-slate-300 dark:text-slate-600" /><p className="mt-3 font-medium text-slate-800 dark:text-slate-200">Select an opportunity</p><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Role details and application options will appear here.</p></div>}
        </div>
      </aside>
    </div>}
  </main>;
}

export function JobDetailRoute() {
  const { jobId = "" } = useParams();
  const { account } = useAuth();
  const [job, setJob] = useState<Opportunity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [appliedIds, setAppliedIds] = useState<Set<string>>(new Set());
  const [applying, setApplying] = useState<string | null>(null);
  const [actionError, setActionError] = useState("");
  const [isSaved, setIsSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError("");
    setJob(null);
    apiRequest<Opportunity>(`/jobs/${encodeURIComponent(jobId)}`, { signal: controller.signal })
      .then(setJob).catch((err) => { if (!controller.signal.aborted) setError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [jobId]);
  useEffect(() => {
    if (!account?.roles?.some((role) => role.toUpperCase() === "STUDENT")) {
      setIsSaved(false);
      return;
    }
    const controller = new AbortController();
    apiRequest<{ items: Opportunity[] }>("/students/saved-jobs", { signal: controller.signal })
      .then((data) => { if (!controller.signal.aborted) setIsSaved((data.items || []).some((item) => item.id === jobId)); })
      .catch(() => { /* Keep job details usable if saved-job state cannot be loaded. */ });
    return () => controller.abort();
  }, [account, jobId]);
  useEffect(() => {
    if (!account?.roles?.some((role) => role.toUpperCase() === "STUDENT")) return;
    const controller = new AbortController();
    apiRequest<{ items: Application[] }>("/modules/internships/applications/me", { signal: controller.signal })
      .then((data) => setAppliedIds(new Set((data.items || []).map((item) => item.opportunity_id || item.opportunity?.id).filter((id): id is string => Boolean(id)))))
      .catch(() => { /* Keep the detail page available if history cannot be loaded. */ });
    return () => controller.abort();
  }, [account]);
  const apply = async (item: Opportunity) => {
    setApplying(item.id); setActionError("");
    try { await apiRequest(`/modules/internships/opportunities/${encodeURIComponent(item.id)}/applications`, { method: "POST" }); setAppliedIds((prev) => new Set(prev).add(item.id)); }
    catch (err) { setActionError(errorMessage(err)); } finally { setApplying(null); }
  };
  const toggleSaved = async (item: Opportunity) => {
    if (!account) {
      window.location.assign("/auth/auth2/login");
      return;
    }
    if (!account.roles.some((role) => role.toUpperCase() === "STUDENT")) {
      setActionError("Saved jobs are available to student accounts.");
      return;
    }
    setActionError("");
    try {
      await apiRequest(`/students/saved-jobs/${encodeURIComponent(item.id)}`, { method: isSaved ? "DELETE" : "POST" });
      setIsSaved(!isSaved);
    } catch (err) {
      setActionError(errorMessage(err));
    }
  };

  return <main className="mx-auto max-w-4xl space-y-4 py-2 animate-fade-up" style={{"--stagger": 1} as CSSProperties}><Link to="/jobs" className="inline-flex items-center gap-1 text-sm text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:text-slate-100"><ArrowLeft className="size-4" /> Back to opportunities</Link>{loading ? <div className="h-96 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-900" /> : error ? <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-sm text-red-800">{error}<div className="mt-3"><Button variant="outline" onClick={() => window.location.assign("/jobs")}>Return to search</Button></div></div> : job ? <><h1 className="sr-only">{job.title}</h1>{actionError && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{actionError}</div>}<DetailPanel job={job} account={account} appliedIds={appliedIds} saved={isSaved} onApply={apply} onToggleSave={toggleSaved} applying={applying} /></> : null}</main>;
}
