import { useEffect, useMemo, useRef, useState, type CSSProperties, type ChangeEvent, type DragEvent } from "react";
import {
  Activity, ArrowRight, BookOpen, BrainCircuit, CheckCircle2, Clock3, FileText,
  FolderKanban, LoaderCircle, RefreshCw, ShieldCheck, UploadCloud, X, Copy, Check, BarChart3, PieChart,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/auth/AuthContext";
import {
  griffinApi,
  type GriffinCurriculumResponse,
  type GriffinCurriculumPreview,
  type GriffinEvaluationEvent,
  type GriffinReportResponse,
  type GriffinResultsResponse,
  type GriffinSavedWorkspace,
} from "@/api/griffin";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_REPORTS = 30;
type Tab = "setup" | "curriculum" | "results";

function formatSize(size: number) {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function asNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
function formatPercent(value: unknown): string {
  const number = asNumber(value);
  if (number === null) return "Not provided";
  return `${(number <= 1 ? number * 100 : number).toFixed(1)}%`;
}
function displayText(value: unknown): string {
  if (Array.isArray(value)) return value.filter(Boolean).map(String).join(", ") || "Not provided";
  if (typeof value === "string" || typeof value === "number") return String(value);
  return "Not provided";
}

export default function GriffinCoreWorkspace() {
  const { account } = useAuth();
  const roleSet = useMemo(() => new Set((account?.roles ?? []).map((role) => role.toUpperCase())), [account]);
  const canBatchEvaluate = ["FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"].some((role) => roleSet.has(role));
  const studentOnly = roleSet.has("STUDENT") && !canBatchEvaluate;
  const maxReportsForRole = studentOnly ? 1 : MAX_REPORTS;
  const [title, setTitle] = useState("Academic Curriculum and Report Evaluation");
  const [activePlacements, setActivePlacements] = useState<Array<{id:string;status:string;start_date?:string|null;end_date?:string|null}>>([]);
  const [activePlacementId, setActivePlacementId] = useState("");
  const [institution, setInstitution] = useState("");
  const [studentName, setStudentName] = useState("");
  const [curriculumFile, setCurriculumFile] = useState<File | null>(null);
  const [reportFiles, setReportFiles] = useState<File[]>([]);
  const [dragTarget, setDragTarget] = useState<"curriculum" | "reports" | null>(null);
  const [tab, setTab] = useState<Tab>("setup");
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<"idle" | "workspace" | "curriculum" | "reports" | "evaluation" | "processing" | "complete" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState("Ready to prepare an evaluation");
  const [workspaceId, setWorkspaceId] = useState<string | null>(null);
  const [curriculum, setCurriculum] = useState<GriffinCurriculumResponse | null>(null);
  const [curriculumPreview, setCurriculumPreview] = useState<GriffinCurriculumPreview | null>(null);
  const [reports, setReports] = useState<GriffinReportResponse[]>([]);
  const [jobId, setJobId] = useState<string | null>(null);
  const [results, setResults] = useState<GriffinResultsResponse | null>(null);
  const [savedWorkspaces, setSavedWorkspaces] = useState<GriffinSavedWorkspace[]>([]);
  const [savedLoading, setSavedLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState<boolean | null>(null);
  const [events, setEvents] = useState<GriffinEvaluationEvent[]>([]);
  const [apiDetailsOpen, setApiDetailsOpen] = useState(false);
  const [apiNoticeDismissed, setApiNoticeDismissed] = useState(false);
  const [pipelineOpen, setPipelineOpen] = useState(false);
  const [alignmentCopied, setAlignmentCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const curriculumInput = useRef<HTMLInputElement>(null);
  const reportsInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (studentOnly && account?.full_name) setStudentName(account.full_name);
  }, [studentOnly, account?.full_name]);

  useEffect(() => {
    if (!studentOnly) return;
    let active = true;
    griffinApi.listMyPlacements().then((payload) => {
      if (!active) return;
      const confirmed = (payload.items ?? []).filter((item) => item.status === "ACTIVE");
      setActivePlacements(confirmed);
      setActivePlacementId((current) => current && confirmed.some((item) => item.id === current) ? current : confirmed[0]?.id ?? "");
    }).catch(() => { if (active) { setActivePlacements([]); setActivePlacementId(""); } });
    return () => { active = false; };
  }, [studentOnly]);

  useEffect(() => {
    let active = true;
    setSavedLoading(true);
    griffinApi.listSavedWorkspaces().then((payload) => { if (active) setSavedWorkspaces(payload.items ?? []); }).catch(() => { if (active) setSavedWorkspaces([]); }).finally(() => { if (active) setSavedLoading(false); });
    return () => { active = false; };
  }, [phase]);

  useEffect(() => {
    let active = true;
    griffinApi.coreStatus().then((health) => { if (active) setConnected(health.available); })
      .catch(() => { if (active) setConnected(false); });
    return () => { active = false; abortRef.current?.abort(); };
  }, []);

  useEffect(() => {
    if (!jobId || phase !== "processing") return;
    let active = true;
    const refresh = async () => {
      try {
        const status = await griffinApi.getEvaluationStatus(jobId);
        if (!active) return;
        try {
          const logPayload = await griffinApi.getEvaluationLogs(jobId);
          if (active && Array.isArray(logPayload.events)) setEvents(logPayload.events as GriffinEvaluationEvent[]);
        } catch { /* status remains authoritative if log retrieval is unavailable */ }
        const nextProgress = asNumber(status.progress_percentage ?? status.progress);
        if (nextProgress !== null) setProgress(Math.max(0, Math.min(100, nextProgress)));
        setStep(status.current_step || "Griffin is processing the evaluation");
        if (status.status === "COMPLETED") {
          const payload = await griffinApi.getResults(jobId);
          if (!active) return;
          setResults(payload);
          setNotice("");
          setProgress(100);
          setPhase("complete");
          setStep("Evaluation completed");
        } else if (status.status === "FAILED") {
          setPhase("error");
          setNotice("Griffin reported that this evaluation failed. Review the processing events and retry after resolving the issue.");
        }
      } catch (error) {
        if (active) setNotice(error instanceof Error ? error.message : "Unable to refresh Griffin evaluation status.");
      }
    };
    void refresh();
    const timer = window.setInterval(() => { void refresh(); }, 4000);
    return () => { active = false; window.clearInterval(timer); };
  }, [jobId, phase]);

  const readiness = useMemo(() => [
    { label: "Evaluation details", done: Boolean(title.trim()) },
    { label: "Curriculum PDF", done: Boolean(curriculum || curriculumFile) },
    { label: "At least one report PDF", done: reports.length > 0 || reportFiles.length > 0 },
    { label: "Griffin Academic API ready", done: connected === true },
  ], [title, curriculum, curriculumFile, reports, reportFiles, connected]);

  const acceptFiles = (files: File[], kind: "curriculum" | "reports") => {
    setNotice("");
    const valid: File[] = [];
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf" && file.type !== "application/octet-stream")) {
        setNotice(`${file.name}: only PDF documents are accepted.`);
        continue;
      }
      if (file.size <= 0 || file.size > MAX_FILE_BYTES) {
        setNotice(`${file.name}: PDF must be larger than 0 bytes and no more than 25 MB.`);
        continue;
      }
      valid.push(file);
    }
    if (kind === "curriculum") {
      if (valid[0]) {
        setCurriculumFile(valid[0]);
        setCurriculum(null);
        setCurriculumPreview(null);
      }
      if (files.length > 1) setNotice("One curriculum PDF is supported per evaluation. The first valid file was selected.");
    } else {
      setReportFiles((previous) => {
        const additions = valid.filter((file) => !previous.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified));
        const merged = [...previous, ...additions];
        if (merged.length > maxReportsForRole) setNotice(studentOnly ? "Student accounts can submit only their own report." : `A maximum of ${maxReportsForRole} reports can be evaluated in one batch.`);
        return merged.slice(0, maxReportsForRole);
      });
    }
  };

  const onCurriculumChange = (event: ChangeEvent<HTMLInputElement>) => {
    acceptFiles(Array.from(event.target.files ?? []), "curriculum");
    event.target.value = "";
  };
  const onReportsChange = (event: ChangeEvent<HTMLInputElement>) => {
    acceptFiles(Array.from(event.target.files ?? []), "reports");
    event.target.value = "";
  };
  const onDrop = (event: DragEvent<HTMLLabelElement>, kind: "curriculum" | "reports") => {
    event.preventDefault();
    setDragTarget(null);
    acceptFiles(Array.from(event.dataTransfer.files), kind);
  };

  const canStart = readiness.every((item) => item.done) && Boolean(curriculumFile && reportFiles.length && !busy && phase !== "processing");

  const startEvaluation = async () => {
    if (!canStart || !curriculumFile || busy) return;
    setBusy(true);
    setNotice("");
    setProgress(0);
    setEvents([]);
    setResults(null);
    try {
      let activeWorkspaceId = workspaceId;
      if (!activeWorkspaceId) {
        setPhase("workspace");
        setStep("Creating secure evaluation workspace");
        const workspaceTitle = institution.trim() ? `${title.trim()} · ${institution.trim()}` : title.trim();
        const created = await griffinApi.createWorkspace(workspaceTitle.slice(0, 255), studentOnly ? activePlacementId : undefined);
        if (!created.id) throw new Error("Griffin did not return a workspace identifier.");
        activeWorkspaceId = created.id;
        setWorkspaceId(created.id);
      }

      let activeCurriculum = curriculum;
      if (!activeCurriculum) {
        setPhase("curriculum");
        setStep("Uploading and extracting curriculum structure");
        activeCurriculum = await griffinApi.uploadCurriculum(activeWorkspaceId, curriculumFile, title.trim());
        if (!activeCurriculum.id) throw new Error("Griffin did not return the extracted curriculum record.");
        setCurriculum(activeCurriculum);
        try { setCurriculumPreview(await griffinApi.getCurriculumPreview(activeCurriculum.id)); } catch { setCurriculumPreview(null); }
        setProgress(18);
      }

      let activeReports = reports;
      if (!activeReports.length) {
        setPhase("reports");
        setStep(`Uploading ${reportFiles.length} student report${reportFiles.length === 1 ? "" : "s"}`);
        const uploaded = await griffinApi.uploadReports(activeWorkspaceId, reportFiles, studentOnly ? account?.full_name : reportFiles.length === 1 ? studentName : undefined);
        if (!uploaded.items?.length) throw new Error("Griffin did not return uploaded report records.");
        activeReports = uploaded.items;
        setReports(activeReports);
        setProgress(32);
      }

      setPhase("evaluation");
      setStep("Starting curriculum-to-report evidence alignment");
      const started = await griffinApi.startEvaluation(activeWorkspaceId, activeReports.map((item) => item.id));
      if (!started.job_id) throw new Error("Griffin did not return an evaluation job identifier.");
      setJobId(started.job_id);
      setPhase("processing");
      setStep("Griffin evaluation is running");
      setProgress(1);
      const controller = new AbortController();
      abortRef.current = controller;
      void griffinApi.listenEvaluationEvents(
        started.job_id,
        (event) => {
          setEvents((previous) => [...previous.slice(-49), event]);
          const next = asNumber(event.progress_percentage ?? event.progress);
          if (next !== null) setProgress(Math.max(0, Math.min(100, next)));
          setStep(String(event.current_step || event.detail || event.step || "Processing curriculum evidence"));
        },
        () => { void griffinApi.getResults(started.job_id).then((payload) => {
          setResults(payload);
          setPhase("complete");
          setProgress(100);
          setStep("Evaluation completed");
        }).catch((error: unknown) => {
          setPhase("error");
          setNotice(error instanceof Error ? error.message : "Unable to retrieve evaluation results.");
        }); },
        (error) => { setNotice(`${error.message}. Griffin status polling will continue.`); },
        controller.signal,
      );
      setTab("results");
    } catch (error) {
      setPhase("error");
      setNotice(error instanceof Error ? error.message : "Unable to start Griffin evaluation.");
    } finally {
      setBusy(false);
    }
  };

  const resetEvaluation = () => {
    abortRef.current?.abort();
    setWorkspaceId(null);
    setCurriculum(null);
    setCurriculumPreview(null);
    setReports([]);
    setJobId(null);
    setResults(null);
    setEvents([]);
    setProgress(0);
    setPhase("idle");
    setStep("Ready to prepare an evaluation");
    setNotice("");
    setCurriculumFile(null);
    setReportFiles([]);
    setTab("setup");
  };

  const resultRows = results?.results ?? [];
  return (
    <div className="kairos-workspace mx-auto w-full max-w-7xl space-y-5 ios-fade-up">
      <header className="space-y-1 animate-fade-up" style={{"--stagger": 1} as CSSProperties}>
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.08em] text-slate-700"><BrainCircuit className="size-4" /> Griffin academic intelligence</div>
        <h1 className="text-[28px] font-bold tracking-[-0.03em] text-slate-950">Curriculum & Report Evaluation</h1>
        <p className="text-[15px] text-slate-800">Prepare an evidence-grounded academic review using an institutional curriculum and student reports.</p>
      </header>

      <section className="grid gap-3 sm:grid-cols-3" aria-label="Griffin workspace overview">
        <div className="rounded-[20px] border border-white/70 bg-white/65 p-4 shadow-sm backdrop-blur-xl"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Saved workspaces</p><p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-slate-950">{savedWorkspaces.length}</p><p className="mt-1 text-xs text-slate-600">Persisted in your Kairos account</p></div>
        <div className="rounded-[20px] border border-white/70 bg-white/65 p-4 shadow-sm backdrop-blur-xl"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Completed evaluations</p><p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-slate-950">{savedWorkspaces.filter((item) => item.status === "COMPLETED").length}</p><p className="mt-1 text-xs text-slate-600">Results available to authorised reviewers</p></div>
        <div className="rounded-[20px] border border-white/70 bg-white/65 p-4 shadow-sm backdrop-blur-xl"><p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">Reports processed</p><p className="mt-2 text-3xl font-semibold tracking-tight tabular-nums text-slate-950">{savedWorkspaces.reduce((sum, item) => sum + (item.reports?.length ?? 0), 0)}</p><p className="mt-1 text-xs text-slate-600">Across saved Griffin workspaces</p></div>
      </section>
      <section className="rounded-[22px] border border-white/70 bg-white/55 p-4 shadow-sm backdrop-blur-xl"><div className="mb-3 flex items-center justify-between gap-3"><div><h2 className="text-sm font-semibold text-slate-950">Recent evaluations</h2><p className="text-xs text-slate-600">Saved workspace history and result snapshots.</p></div><Badge variant="secondary">{savedLoading ? "Syncing…" : `${savedWorkspaces.length} saved`}</Badge></div>
        {savedWorkspaces.length ? <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{savedWorkspaces.slice(0, 6).map((item) => <button key={item.id} type="button" onClick={() => { if (item.results) { setResults(item.results); setJobId(item.job_id ?? null); setPhase(item.status === "COMPLETED" ? "complete" : item.status === "FAILED" ? "error" : "idle"); setTab("results"); } else { setWorkspaceId(item.workspace_id); setTitle(item.title); setActivePlacementId(item.placement_id ?? ""); setTab("setup"); setNotice("This saved workspace has no completed result snapshot yet. Continue its workflow from the setup tab."); } }} className="group rounded-[15px] border border-slate-200/80 bg-white/75 p-3 text-left transition hover:border-blue-300 hover:bg-white hover:shadow-sm"><div className="flex items-start justify-between gap-2"><span className="line-clamp-2 text-[13px] font-semibold text-slate-900">{item.title}</span><Badge variant={item.status === "COMPLETED" ? "default" : "secondary"}>{item.status}</Badge></div><p className="mt-2 text-[11px] text-slate-500">{item.reports?.length ?? 0} reports · {item.curriculum?.filename ? String(item.curriculum.filename) : "Curriculum pending"}</p><p className="mt-1 text-[11px] text-slate-500">{item.linkage_status === "LINKED" ? "Linked to confirmed placement" : "Standalone · unlinked from Kairos placement"}</p><p className="mt-1 text-[11px] font-medium text-blue-700">{item.results ? "Open saved results →" : "Resume workspace →"}</p></button>)}</div> : <p className="rounded-xl border border-dashed border-slate-200 bg-white/40 px-4 py-5 text-center text-xs text-slate-600">Your saved Griffin evaluations will appear here after you create a workspace.</p>}
      </section>

      {connected === false && !apiNoticeDismissed && (
        <div role="status" className="rounded-[16px] border border-amber-300/80 bg-amber-50/90 px-4 py-2.5 text-amber-950 backdrop-blur-2xl">
          <div className="flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-2 text-[13px] font-medium"><ShieldCheck className="size-4 shrink-0 text-amber-700" /><span className="truncate">Griffin Academic API host is not configured (GRIFFIN_EVALUATION_BASE_URL)</span></div>
            <div className="flex shrink-0 items-center gap-1">
              <button type="button" className="rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-amber-950 hover:bg-amber-100" aria-expanded={apiDetailsOpen} onClick={() => setApiDetailsOpen((open) => !open)}>{apiDetailsOpen ? "Hide details" : "Configure"}</button>
              <button type="button" className="flex size-7 items-center justify-center rounded-lg text-amber-900/70 hover:bg-amber-100" aria-label="Dismiss API configuration notice" onClick={() => setApiNoticeDismissed(true)}><X className="size-4" /></button>
            </div>
          </div>
          {apiDetailsOpen && <div className="mt-2 border-t border-amber-300/60 pt-2 text-[13px] leading-5 text-amber-950">Set <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono">GRIFFIN_EVALUATION_BASE_URL</code> on the backend to the Griffin Academic API host and confirm its database is available. Provider credentials must remain server-side. Refresh this workspace after configuration.</div>}
        </div>
      )}

      <div className="inline-flex w-fit max-w-full flex-wrap gap-1 rounded-[16px] border border-white/75 bg-white/50 p-1 backdrop-blur-xl">
        {([["setup", "Evaluation setup", FolderKanban], ["curriculum", "Curriculum structure", BookOpen], ["results", "Evidence & results", Activity]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={"inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-transparent px-4 py-2 text-[14px] transition-all duration-200 ease-out " + (tab === id ? "bg-white/95 font-semibold text-slate-950 shadow-2xs" : "text-slate-700 hover:bg-white/55 hover:text-slate-950")}>
            <Icon className="size-4" />{label}
            {id === "results" && resultRows.length > 0 && <Badge variant="secondary">{resultRows.length}</Badge>}
          </button>
        ))}
      </div>

      {tab === "setup" && (
        <div className="grid items-start gap-5 lg:grid-cols-12">
          <section className="apple-glass animate-fade-up divide-y divide-slate-900/10 overflow-hidden rounded-[26px] lg:col-span-8" style={{"--stagger": 6} as CSSProperties}>
            <div className="p-6">
              <div className="mb-5 flex items-center gap-3"><span className="text-[12px] font-bold tracking-[0.12em] text-slate-500">01</span><div><h2 className="text-[17px] font-semibold text-slate-950">Review context</h2><p className="text-[13px] text-slate-700">Set the academic review identity and scope.</p></div></div>
              <div className="grid gap-4 md:grid-cols-3">
                <div className="min-w-0 space-y-1.5"><label htmlFor="griffin-title" className="text-[13px] font-semibold text-slate-800">Evaluation title <span className="text-rose-600">*</span></label><Input id="griffin-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={255} placeholder="e.g. BSc Data Science alignment" disabled={Boolean(workspaceId)} className="h-10 rounded-[12px] border border-slate-200/80 bg-white/75 text-[14px] text-slate-950 shadow-none focus-visible:ring-4 focus-visible:ring-[#007AFF]/15" /></div>
                <div className="min-w-0 space-y-1.5"><label htmlFor="griffin-institution" className="text-[13px] font-semibold text-slate-800">Institution / department</label><Input id="griffin-institution" value={institution} onChange={(event) => setInstitution(event.target.value)} maxLength={160} placeholder="University / department" className="h-10 rounded-[12px] border border-slate-200/80 bg-white/75 text-[14px] text-slate-950 shadow-none focus-visible:ring-4 focus-visible:ring-[#007AFF]/15" /></div>
                <div className="min-w-0 space-y-1.5"><label htmlFor="griffin-student" className="text-[13px] font-semibold text-slate-800">Student name <span className="font-normal text-slate-600">(optional)</span></label><Input id="griffin-student" value={studentOnly ? account?.full_name ?? "" : studentName} onChange={(event) => setStudentName(event.target.value)} maxLength={160} disabled={studentOnly || reportFiles.length > 1} placeholder={reportFiles.length > 1 ? "Identity extracted per report" : "Candidate name"} className="h-10 rounded-[12px] border border-slate-200/80 bg-white/75 text-[14px] text-slate-950 shadow-none focus-visible:ring-4 focus-visible:ring-[#007AFF]/15" /></div>
              </div>
              {studentOnly && <div className="mt-4 space-y-1.5"><label htmlFor="griffin-placement" className="text-[13px] font-semibold text-slate-800">Link to a confirmed placement <span className="font-normal text-slate-600">(optional)</span></label><select id="griffin-placement" value={activePlacementId} onChange={(event) => setActivePlacementId(event.target.value)} disabled={Boolean(workspaceId)} className="h-10 w-full rounded-[12px] border border-slate-200/80 bg-white/75 px-3 text-[14px] text-slate-950"><option value="">Continue without placement link</option>{activePlacements.map((item) => <option key={item.id} value={item.id}>{item.id.slice(0, 8)} · {item.start_date || "Start pending"} to {item.end_date || "End pending"}</option>)}</select><p className="text-[12px] text-slate-600">{activePlacementId ? "This evaluation will be linked to your selected placement and eligible results can sync to your student profile." : "You can evaluate independently. This workspace remains standalone and its results will not change your official placement or student profile."}</p></div>}
            </div>

            <div className="p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3"><span className="text-[12px] font-bold tracking-[0.12em] text-slate-500">02</span><div><h2 className="text-[17px] font-semibold text-slate-950">Institutional curriculum</h2><p className="text-[13px] text-slate-700">One authoritative curriculum or syllabus anchors the evaluation.</p></div></div>
                <span className="rounded-full border border-slate-300/80 bg-white/65 px-2.5 py-1 text-[11px] font-semibold text-slate-700">Required</span>
              </div>
              <input id="griffin-curriculum-file" ref={curriculumInput} type="file" accept=".pdf,application/pdf" className="sr-only" onChange={onCurriculumChange} />
              {curriculum ? (
                <div className="flex min-h-14 items-center gap-3 rounded-[14px] border border-emerald-500/30 bg-emerald-50/75 px-3 py-2">
                  <FileText className="size-5 shrink-0 text-emerald-700" />
                  <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-slate-950">{curriculum.filename}</p><p className="text-[12px] text-slate-700">{curriculum.total_units} units · {curriculum.total_topics} extracted topics</p></div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald-800"><span className="size-1.5 rounded-full bg-emerald-500" /> Ready</span>
                  <Button size="icon" variant="ghost" aria-label="Remove curriculum" disabled={busy || Boolean(workspaceId)} onClick={() => { setCurriculum(null); setCurriculumPreview(null); setCurriculumFile(null); }}><X className="size-4" /></Button>
                </div>
              ) : curriculumFile ? (
                <div className="flex h-14 items-center gap-3 rounded-[14px] border border-white/80 bg-white/65 px-3">
                  <FileText className="size-5 shrink-0 text-slate-700" />
                  <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-semibold text-slate-950">{curriculumFile.name}</p><p className="text-[12px] text-slate-700">{formatSize(curriculumFile.size)} · PDF</p></div>
                  <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-emerald-800"><span className="size-1.5 rounded-full bg-emerald-500" /> Ready</span>
                  <Button size="icon" variant="ghost" aria-label="Replace curriculum PDF" disabled={busy || Boolean(workspaceId)} onClick={() => curriculumInput.current?.click()}><RefreshCw className="size-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Remove curriculum" disabled={busy || Boolean(workspaceId)} onClick={() => setCurriculumFile(null)}><X className="size-4" /></Button>
                </div>
              ) : (
                <label htmlFor="griffin-curriculum-file" onDragEnter={(event) => { event.preventDefault(); setDragTarget("curriculum"); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); setDragTarget(null); }} onDrop={(event) => onDrop(event, "curriculum")} className={"ios-dropzone flex min-h-20 cursor-pointer items-center justify-center gap-3 rounded-[16px] px-4 text-center " + (dragTarget === "curriculum" ? "border-[#007AFF] bg-white/70" : "border-slate-400/60 bg-white/45 hover:border-[#007AFF] hover:bg-white/70")}>
                  <UploadCloud className="size-5 shrink-0 text-slate-700" /><span className="text-[13px] font-medium text-slate-800">Drop curriculum PDF or browse <span className="font-normal text-slate-600">· PDF only, max 25 MB</span></span>
                </label>
              )}
            </div>

            <div className="p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3"><span className="text-[12px] font-bold tracking-[0.12em] text-slate-500">03</span><div><h2 className="text-[17px] font-semibold text-slate-950">Student reports</h2><p className="text-[13px] text-slate-700">{studentOnly ? "Add your own report for evaluation." : "Add individual reports for single or batch evaluation."}</p></div></div>
                <span className="rounded-full border border-slate-300/80 bg-white/65 px-2.5 py-1 text-[11px] font-semibold text-slate-700">Required</span>
              </div>
              <label onDragEnter={(event) => { event.preventDefault(); setDragTarget("reports"); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); setDragTarget(null); }} onDrop={(event) => onDrop(event, "reports")} className={"ios-dropzone flex h-20 cursor-pointer items-center justify-center gap-3 rounded-[16px] border-[1.5px] border-dashed border-slate-400/60 bg-white/45 px-4 text-center transition-colors hover:border-[#007AFF] hover:bg-white/70 " + (dragTarget === "reports" ? "border-[#007AFF] bg-white/75" : "")}>
                <input ref={reportsInput} type="file" accept=".pdf,application/pdf" multiple={!studentOnly} className="sr-only" onChange={onReportsChange} />
                <UploadCloud className="size-5 shrink-0 text-slate-700" /><span className="text-[13px] font-semibold text-slate-800">Drop student report PDFs or browse <span className="font-normal text-slate-600">(Max 25 MB)</span></span>
              </label>
              {(reportFiles.length > 0 || reports.length > 0) && (
                <div className="mt-3 space-y-2">
                  <div className="flex items-center justify-between text-[12px] text-slate-700"><span>{reports.length ? "Reports uploaded to Griffin" : "Selected reports"}</span><span className="tabular-nums">{reports.length || reportFiles.length} / {maxReportsForRole}</span></div>
                  {(reports.length ? reports : reportFiles).map((item) => {
                    const name = "filename" in item ? item.filename : item.name;
                    const key = "id" in item ? item.id : item.name + "-" + item.lastModified;
                    return <div key={key} className="flex min-h-12 items-center gap-3 rounded-[12px] border border-white/75 bg-white/55 px-3 py-2">
                      <FileText className="size-4 shrink-0 text-slate-700" /><span className="min-w-0 flex-1 truncate text-[13px] text-slate-900">{name}</span>
                      {"size" in item && <span className="text-[12px] text-slate-700">{formatSize(item.size)}</span>}
                      {!reports.length && <Button size="icon" variant="ghost" aria-label={"Remove " + name} disabled={busy || Boolean(workspaceId)} onClick={() => setReportFiles((previous) => previous.filter((file) => file !== item))}><X className="size-4" /></Button>}
                    </div>;
                  })}
                </div>
              )}
            </div>
            {notice && <div role="alert" className="mx-6 mb-5 rounded-[14px] border border-rose-200/80 bg-rose-50/90 px-4 py-3 text-[13px] text-rose-900">{notice}</div>}
            {(busy || phase === "processing" || phase === "complete") && (
              <div className="space-y-3 border-t border-slate-900/10 p-6">
                <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-[13px] font-medium text-slate-800">{phase === "complete" ? <CheckCircle2 className="size-4 text-emerald-600" /> : <LoaderCircle className="size-4 animate-spin text-slate-700" />}{step}</div><span className="font-mono text-[12px] tabular-nums text-slate-700">{Math.round(progress)}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-900/10"><div className="h-full rounded-full bg-[#007AFF] transition-all" style={{ width: String(progress) + "%" }} /></div>
                {workspaceId && <p className="text-[12px] text-slate-700">Workspace: <span className="font-mono">{workspaceId}</span></p>}
                {jobId && <p className="text-[12px] text-slate-700">Evaluation job: <span className="font-mono">{jobId}</span></p>}
              </div>
            )}
          </section>

          <aside className="apple-glass animate-fade-up sticky top-5 space-y-6 rounded-[26px] p-6 lg:col-span-4" style={{"--stagger": 7} as CSSProperties}>
            <section>
              <div className="flex items-center justify-between gap-3"><div><h2 className="text-[17px] font-semibold text-slate-950">Readiness</h2><p className="mt-0.5 text-[13px] text-slate-700">{readiness.filter((item) => item.done).length} of {readiness.length} ready</p></div><span className="font-mono text-[22px] font-semibold tabular-nums text-slate-950">{Math.round((readiness.filter((item) => item.done).length / readiness.length) * 100)}%</span></div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-900/10"><div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: String((readiness.filter((item) => item.done).length / readiness.length) * 100) + "%" }} /></div>
              <div className="mt-4 space-y-3">
                {readiness.map((item, index) => <div key={item.label} className="flex items-center gap-2.5 text-[13px]">
                  {item.done ? <CheckCircle2 className="size-4 shrink-0 text-emerald-600" /> : index === 3 ? <ShieldCheck className="size-4 shrink-0 text-amber-600" /> : <span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-slate-400 text-[10px] text-slate-500">○</span>}
                  <span className={item.done ? "text-slate-900" : "text-slate-700"}>{index === 3 ? "Academic API connected" : item.label === "At least one report PDF" ? "Student report PDF" : item.label}</span>
                  <span className="ml-auto text-[11px] text-slate-500">{item.done ? "Ready" : index === 3 ? "Required" : "Pending"}</span>
                </div>)}
              </div>
            </section>

            <section className="space-y-3 animate-fade-up" style={{"--stagger": 8} as CSSProperties}>
              {phase === "complete" ? <Button onClick={resetEvaluation} className="h-11 w-full rounded-[14px] bg-slate-950 text-white hover:bg-slate-800">New evaluation <RefreshCw className="size-4" /></Button> : (
                <Button disabled={!canStart} onClick={() => void startEvaluation()} className="h-11 w-full rounded-[14px] bg-slate-950 text-white hover:bg-slate-800 disabled:cursor-not-allowed disabled:bg-slate-900/40 disabled:text-white/80">
                  {busy ? "Preparing evaluation…" : phase === "processing" ? "Evaluation running…" : "Run Evaluation"} <ArrowRight className="size-4" />
                </Button>
              )}
              <p className="text-center text-[12px] text-slate-600">{canStart ? "All checks passed. Ready to run." : "Complete all four checks to enable evaluation."}</p>
            </section>

            <section className="border-t border-slate-900/10 pt-4 animate-fade-up" style={{"--stagger": 9} as CSSProperties}>
              <button type="button" aria-expanded={pipelineOpen} onClick={() => setPipelineOpen((open) => !open)} className="flex w-full items-center justify-between text-left"><span className="text-[14px] font-semibold text-slate-950">Evaluation pipeline</span><span className="text-[12px] font-medium text-slate-700">{pipelineOpen ? "Hide" : "Preview"}</span></button>
              {pipelineOpen && <ol className="mt-4 space-y-3">{["Create workspace", "Extract curriculum topics", "Map report evidence"].map((label, index) => <li key={label} className="flex items-start gap-3 text-[13px] text-slate-700"><span className="flex size-6 shrink-0 items-center justify-center rounded-full border border-slate-300 bg-white/55 text-[11px] font-semibold text-slate-700">{index + 1}</span><span className="pt-0.5">{label}</span></li>)}</ol>}
            </section>

            <div className="border-t border-slate-900/10 pt-4">
              <div className="flex items-center gap-2 text-[13px] font-semibold text-slate-900"><ShieldCheck className="size-4 text-slate-700" /> Evidence-first assessment</div>
              <p className="mt-1.5 text-[12px] leading-5 text-slate-700">Griffin findings support decisions. Faculty retain responsibility for academic judgement and final sign-off.</p>
              {workspaceId && <Button variant="outline" className="mt-3 w-full" onClick={resetEvaluation}><RefreshCw className="size-4" /> Start over</Button>}
            </div>
          </aside>
        </div>
      )}
      {tab === "curriculum" && (
        <div className="space-y-4">
          {curriculum ? <div className="space-y-4"><Card className="animate-fade-up" style={{"--stagger": 8} as CSSProperties}><CardHeader><CardTitle>{curriculum.title}</CardTitle><CardDescription>{curriculum.filename}</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-3"><div className="rounded-xl border p-4"><p className="text-[13px] text-slate-700">Extracted units</p><p className="mt-1 text-2xl font-semibold tabular-nums">{curriculum.total_units}</p></div><div className="rounded-xl border p-4"><p className="text-[13px] text-slate-700">Extracted topics</p><p className="mt-1 text-2xl font-semibold tabular-nums">{curriculum.total_topics}</p></div><div className="rounded-xl border p-4"><p className="text-[13px] text-slate-700">Curriculum record</p><p className="mt-1 truncate font-mono text-xs">{curriculum.id}</p></div></CardContent></Card>{curriculumPreview?.units?.length ? <Card className="animate-fade-up" style={{"--stagger": 9} as CSSProperties}><CardHeader><CardTitle>Extracted curriculum outline</CardTitle><CardDescription>Units and topics parsed from the uploaded source document.</CardDescription></CardHeader><CardContent className="space-y-3">{curriculumPreview.units.map((unit, unitIndex) => <details key={unit.id} className="animate-fade-up rounded-[14px] border border-white/60 bg-white/20 p-3" style={{"--stagger": 10 + unitIndex} as CSSProperties} open={curriculumPreview.units.length <= 4}><summary className="cursor-pointer text-sm font-medium">Unit {unit.unit_number}: {unit.unit_title}<span className="ml-2 text-xs font-normal text-slate-700">{unit.topics.length} topics</span></summary>{unit.description && <p className="mt-2 text-[13px] text-slate-700">{unit.description}</p>}<ul className="mt-3 space-y-2">{unit.topics.map((topic, topicIndex) => <li key={topic.id} className="animate-fade-up flex gap-2 text-sm" style={{"--stagger": 14 + topicIndex} as CSSProperties}><span className="font-mono text-[13px] text-slate-700">{topic.code || "•"}</span><span>{topic.title}</span></li>)}</ul></details>)}</CardContent></Card> : <Card><CardContent className="py-6 text-[14px] text-slate-700">Griffin returned curriculum totals, but a structured outline preview was not available for this document.</CardContent></Card>}</div> : <Card><CardContent className="py-12 text-center"><BookOpen className="mx-auto mb-3 size-7 text-slate-700" /><p className="font-medium">No curriculum extracted yet</p><p className="mt-1 text-[14px] text-slate-700">Upload a curriculum PDF and run the preparation stage to view extracted structure.</p><Button className="mt-4" variant="outline" onClick={() => setTab("setup")}>Add curriculum</Button></CardContent></Card>}
        </div>
      )}

      {tab === "results" && (
        <div className="space-y-5">
          {phase === "processing" && (
            <Card>
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-sm font-medium"><LoaderCircle className="size-4 animate-spin" />{step}</div>
                  <span className="font-mono text-xs tabular-nums">{Math.round(progress)}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>
                {jobId && <p className="text-xs text-muted-foreground">Job {jobId}</p>}
              </CardContent>
            </Card>
          )}
          {resultRows.length > 0 ? resultRows.map((result, resultIndex) => {
            const payload = readObject(result.griffin_result);
            const report = readObject(payload.report);
            const metadata = readObject(report.metadata);
            const parser = readObject(payload.parser);
            const detection = readObject(parser.format_detection);
            const selection = readObject(parser.parser_selection);
            type EvidenceRecord = Record<string, unknown> & {
              matches: Record<string, unknown>[];
              primary_match: Record<string, unknown> | null;
            };
            const evidence: EvidenceRecord[] = (Array.isArray(payload.results) ? payload.results.map(readObject) : []).map((item): EvidenceRecord => {
              const candidates = Array.isArray(item.matches) ? item.matches.map(readObject) : [];
              const accepted = candidates.filter((match) => {
                const subjectFit = asNumber(match.subject_score);
                const topicFit = asNumber(match.topic_score);
                const alignment = asNumber(match.alignment_score);
                if (subjectFit === null || topicFit === null || alignment === null) return false;
                const toPercent = (value: number) => value <= 1 ? value * 100 : value;
                return toPercent(subjectFit) >= 55 && toPercent(topicFit) >= 55 && toPercent(alignment) >= 60;
              }).sort((a, b) => {
                const quality = (match: Record<string, unknown>) => {
                  const scale = (value: unknown) => {
                    const number = asNumber(value) ?? 0;
                    return number <= 1 ? number * 100 : number;
                  };
                  return scale(match.subject_score) * 0.4 + scale(match.topic_score) * 0.35 + scale(match.alignment_score) * 0.25;
                };
                return quality(b) - quality(a);
              });
              return { ...item, matches: accepted, primary_match: accepted[0] ?? null };
            });
            const matched = evidence.filter((item) => Array.isArray(item.matches) && item.matches.length > 0);
            const alignmentScores = evidence.map((item) => {
              const matches = Array.isArray(item.matches) ? item.matches.map(readObject) : [];
              const primary = readObject(item.primary_match);
              return asNumber(primary.alignment_score ?? matches[0]?.alignment_score);
            }).filter((value): value is number => value !== null);
            const meanAlignment = alignmentScores.length
              ? alignmentScores.reduce((total, value) => total + value, 0) / alignmentScores.length
              : null;
            const reportTitle = displayText(metadata.title) !== "Not provided"
              ? displayText(metadata.title)
              : result.report_name || "Student report";
            const mappingGroups = new Map<string, { subject: string; topic: string; scores: number[]; subjectFits: number[]; topicFits: number[] }>();
            for (const item of evidence) {
              const matches = Array.isArray(item.matches) ? item.matches.map(readObject) : [];
              // One evidence span contributes only its strongest candidate to a subject-topic pair.
              const seen = new Set<string>();
              for (const match of matches) {
                const subject = displayText(match.subject);
                const topic = displayText(match.topic);
                if (subject === "Not provided" || topic === "Not provided") continue;
                const key = subject + "\\u0000" + topic;
                if (seen.has(key)) continue;
                seen.add(key);
                const toPercent = (value: unknown) => {
                  const number = asNumber(value);
                  return number === null ? null : (number <= 1 ? number * 100 : number);
                };
                const subjectFit = toPercent(match.subject_score);
                const topicFit = toPercent(match.topic_score);
                const alignment = toPercent(match.alignment_score);
                if (subjectFit === null || topicFit === null || alignment === null) continue;
                const group = mappingGroups.get(key) ?? { subject, topic, scores: [], subjectFits: [], topicFits: [] };
                group.scores.push(subjectFit * 0.4 + topicFit * 0.35 + alignment * 0.25);
                group.subjectFits.push(subjectFit);
                group.topicFits.push(topicFit);
                mappingGroups.set(key, group);
              }
            }
            const rankedMappings = Array.from(mappingGroups.values())
              .map((group) => ({
                subject: group.subject,
                topic: group.topic,
                quality: group.scores.reduce((sum, score) => sum + score, 0) / group.scores.length,
                subjectFit: group.subjectFits.reduce((sum, score) => sum + score, 0) / group.subjectFits.length,
                topicFit: group.topicFits.reduce((sum, score) => sum + score, 0) / group.topicFits.length,
                evidenceCount: group.scores.length,
              }))
              .filter((mapping) => mapping.quality >= 62)
              .sort((a, b) => b.quality - a.quality)
              .slice(0, 10);
            // Largest-remainder rounding keeps the visible top-N distribution at exactly 100.0%.
            const rawTenths = rankedMappings.map((mapping) => mapping.quality / rankedMappings.reduce((sum, item) => sum + item.quality, 0) * 1000);
            const roundedTenths = rawTenths.map(Math.floor);
            const remainingTenths = rankedMappings.length ? 1000 - roundedTenths.reduce((sum, value) => sum + value, 0) : 0;
            const remainderOrder = rawTenths.map((value, index) => ({ index, remainder: value - Math.floor(value) }))
              .sort((a, b) => b.remainder - a.remainder);
            for (let index = 0; index < remainingTenths; index += 1) {
              const target = remainderOrder[index % remainderOrder.length];
              if (target) roundedTenths[target.index] += 1;
            }
            const alignmentRows = rankedMappings.map((mapping, index) => ({
              srno: index + 1,
              subject: mapping.subject,
              topics: [mapping.topic],
              subjectFit: mapping.subjectFit,
              topicFit: mapping.topicFit,
              evidenceCount: mapping.evidenceCount,
              percentage: roundedTenths[index] / 10,
            }));
            const mappedCount = evidence.filter((item) => Array.isArray(item.matches) && item.matches.length > 0).length;
            const unmappedCount = Math.max(0, evidence.length - mappedCount);
            const chartPercent = (value: number | null) => value === null ? 0 : Math.max(0, Math.min(100, value));
            const copyAlignmentTable = async () => {
              const rows = [
                ["Sr. No.", "Subject", "Topics", "Percentage mapped"],
                ...alignmentRows.map((row) => [String(row.srno), row.subject, row.topics.join("; "), row.percentage.toFixed(1) + "%"]),
              ];
              try {
                await navigator.clipboard.writeText(rows.map((row) => row.join("\t")).join("\n"));
                setAlignmentCopied(true);
                window.setTimeout(() => setAlignmentCopied(false), 2200);
              } catch {
                setNotice("Clipboard access was blocked. Select and copy the alignment table manually.");
              }
            };
            return (
              <Card key={String(result.id ?? resultIndex)} className="animate-fade-up">
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <CardTitle>{reportTitle}</CardTitle>
                      <CardDescription>{displayText(metadata.authors) !== "Not provided" ? displayText(metadata.authors) : result.student_name || "Student identity not extracted"} · {result.report_name || "Uploaded report"}</CardDescription>
                    </div>
                    <Badge variant="outline">{evidence.length} evidence spans</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-5">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <div className="rounded-[14px] border border-white/55 bg-white/20 p-4">
                      <p className="text-[13px] text-slate-700">Evidence spans</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">{evidence.length}</p>
                      <p className="mt-1 text-xs text-slate-600">Returned by Griffin</p>
                    </div>
                    <div className="rounded-[14px] border border-white/55 bg-white/20 p-4">
                      <p className="text-[13px] text-slate-700">Evidence with curriculum matches</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">{matched.length}</p>
                      <p className="mt-1 text-xs text-slate-600">Of {evidence.length} evidence spans</p>
                    </div>
                    <div className="rounded-[14px] border border-white/55 bg-white/20 p-4">
                      <p className="text-[13px] text-slate-700">Mean top-match alignment</p>
                      <p className="mt-1 text-2xl font-semibold tabular-nums">{meanAlignment === null ? "N/A" : formatPercent(meanAlignment)}</p>
                      <p className="mt-1 text-xs text-slate-600">Calculated from returned primary matches, not a coverage score</p>
                    </div>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="rounded-xl border border-white/55 bg-white/20 p-3"><p className="text-xs text-slate-600">Pipeline</p><p className="mt-1 text-sm font-semibold">{displayText(payload.pipeline)}</p></div>
                    <div className="rounded-xl border border-white/55 bg-white/20 p-3"><p className="text-xs text-slate-600">Detected format</p><p className="mt-1 text-sm font-semibold">{displayText(detection.detected_format)}</p><p className="text-xs text-slate-600">Confidence {formatPercent(detection.confidence)}</p></div>
                    <div className="rounded-xl border border-white/55 bg-white/20 p-3"><p className="text-xs text-slate-600">Selected parser</p><p className="mt-1 text-sm font-semibold break-words">{displayText(selection.selected_parser || parser.parser)}</p></div>
                    <div className="rounded-xl border border-white/55 bg-white/20 p-3"><p className="text-xs text-slate-600">Report text</p><p className="mt-1 text-sm font-semibold">{asNumber(report.sentence_count) ?? 0} sentences · {asNumber(report.token_count) ?? 0} tokens</p></div>
                  </div>

                  <section className="space-y-3">
                    <div className="grid gap-3 lg:grid-cols-2">
                      <div className="rounded-[16px] border border-white/65 bg-white/30 p-4">
                        <div className="mb-3 flex items-center gap-2"><BarChart3 className="size-4 text-slate-700" /><h3 className="text-sm font-semibold text-slate-950">Subject alignment</h3></div>
                        {alignmentRows.length ? <div className="space-y-3">{alignmentRows.map((row) => <div key={row.subject} className="space-y-1.5"><div className="flex items-center justify-between gap-3 text-xs"><span className="min-w-0 truncate font-medium text-slate-800">{row.subject}</span><span className="shrink-0 font-semibold tabular-nums text-slate-900">{row.percentage === null ? "N/A" : row.percentage.toFixed(1) + "%"}</span></div><div className="h-2 overflow-hidden rounded-full bg-slate-900/10"><div className="h-full rounded-full bg-[#007AFF]" style={{ width: chartPercent(row.percentage) + "%" }} /></div></div>)}</div> : <p className="text-xs text-slate-600">No subject-level alignment scores were returned.</p>}
                      </div>
                      <div className="rounded-[16px] border border-white/65 bg-white/30 p-4">
                        <div className="mb-3 flex items-center gap-2"><PieChart className="size-4 text-slate-700" /><h3 className="text-sm font-semibold text-slate-950">Evidence mapping distribution</h3></div>
                        <div className="flex flex-wrap items-center gap-5">
                          <div className="size-40 shrink-0 rounded-full shadow-inner ring-4 ring-white/70" role="img" aria-label={`${mappedCount} mapped and ${unmappedCount} unmatched evidence spans`} style={{ background: `conic-gradient(#16a34a 0% ${evidence.length ? mappedCount / evidence.length * 100 : 0}%, #e2e8f0 ${evidence.length ? mappedCount / evidence.length * 100 : 0}% 100%)` }}>
                            <div className="m-5 flex size-30 items-center justify-center rounded-full bg-white/95 text-center shadow-sm"><div><p className="text-2xl font-semibold tabular-nums text-slate-950">{evidence.length ? Math.round(mappedCount / evidence.length * 100) : 0}%</p><p className="text-[10px] text-slate-600">mapped</p></div></div>
                          </div>
                          <div className="space-y-2 text-xs text-slate-700"><p className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-green-600" />Mapped <strong className="tabular-nums text-slate-950">{mappedCount}</strong></p><p className="flex items-center gap-2"><span className="size-2.5 rounded-sm bg-slate-200" />Unmatched <strong className="tabular-nums text-slate-950">{unmappedCount}</strong></p><p className="text-[11px] text-slate-500">Based on evidence spans with at least one returned curriculum match.</p></div>
                        </div>
                      </div>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><h3 className="text-sm font-semibold">Curriculum alignment table</h3><p className="text-xs text-slate-600">Top 10 subject-topic mappings that pass subject-fit, topic-fit and alignment thresholds. Percentages are normalised to 100% across accepted mappings.</p></div>
                      <Button type="button" variant="outline" size="sm" className="h-8 gap-2 rounded-lg" onClick={() => void copyAlignmentTable()}><Copy className="size-3.5" />{alignmentCopied ? "Copied" : "Copy complete table"}{alignmentCopied && <Check className="size-3.5 text-emerald-600" />}</Button>
                    </div>
                    <div className="overflow-x-auto rounded-[14px] border border-slate-200/80 bg-white/55">
                      <table className="w-full min-w-[620px] text-left text-xs">
                        <thead className="bg-slate-100/90 text-slate-700"><tr><th className="px-3 py-3 font-semibold">Sr. No.</th><th className="px-3 py-3 font-semibold">Subject</th><th className="px-3 py-3 font-semibold">Topics</th><th className="px-3 py-3 text-right font-semibold">Percentage mapped</th></tr></thead>
                        <tbody className="divide-y divide-slate-200/80">{alignmentRows.length ? alignmentRows.map((row) => <tr key={row.srno} className="align-top"><td className="px-3 py-3 tabular-nums text-slate-600">{row.srno}</td><td className="px-3 py-3 font-semibold text-slate-900">{row.subject}</td><td className="px-3 py-3 text-slate-700">{row.topics.length ? row.topics.join(", ") : "Not provided"}<p className="mt-1 text-[10px] text-slate-500">Subject fit {row.subjectFit.toFixed(1)}% · Topic fit {row.topicFit.toFixed(1)}% · {row.evidenceCount} evidence span(s)</p></td><td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{row.percentage.toFixed(1)}%</td></tr>) : <tr><td colSpan={4} className="px-3 py-6 text-center text-slate-600">No curriculum subject matches were returned.</td></tr>}</tbody>
                      </table>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><h3 className="text-sm font-semibold">Supporting evidence table</h3><p className="text-xs text-slate-600">Evidence passages and the strongest returned curriculum match supporting each mapping.</p></div>
                      <Badge variant="secondary">{evidence.length} evidence records</Badge>
                    </div>
                    <div className="overflow-x-auto rounded-[14px] border border-slate-200/80 bg-white/55">
                      <table className="w-full min-w-[820px] text-left text-xs">
                        <thead className="bg-slate-100/90 text-slate-700"><tr><th className="px-3 py-3 font-semibold">Sr. No.</th><th className="px-3 py-3 font-semibold">Evidence / source</th><th className="px-3 py-3 font-semibold">Mapped subject and topic</th><th className="px-3 py-3 text-right font-semibold">Alignment</th><th className="px-3 py-3 font-semibold">Evidence excerpt</th></tr></thead>
                        <tbody className="divide-y divide-slate-200/80">{evidence.length ? evidence.map((item, index) => { const matches = Array.isArray(item.matches) ? item.matches.map(readObject) : []; const primary = Object.keys(readObject(item.primary_match)).length ? readObject(item.primary_match) : matches[0] ?? {}; const score = asNumber(primary.alignment_score); const sourceLocation = [item.chapter_title || item.chapter, item.section_title || item.section, item.page_number || item.page ? "Page " + String(item.page_number || item.page) : null].filter(Boolean).join(" · "); return <tr key={String(item.id ?? index)} className="align-top"><td className="px-3 py-3 tabular-nums text-slate-600">{index + 1}</td><td className="px-3 py-3 text-slate-700">{sourceLocation || "Location unavailable"}</td><td className="px-3 py-3"><p className="font-semibold text-slate-900">{displayText(primary.subject)}</p><p className="mt-1 text-slate-700">{displayText(primary.topic)}</p></td><td className="px-3 py-3 text-right font-semibold tabular-nums text-slate-900">{score === null ? "N/A" : formatPercent(score)}</td><td className="max-w-[420px] px-3 py-3 leading-5 text-slate-700">{displayText(item.evidence ?? item.sentence ?? item.input)}</td></tr>; }) : <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-600">No supporting evidence records were returned.</td></tr>}</tbody>
                      </table>
                    </div>
                  </section>

                  <section className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div><h3 className="text-sm font-semibold">Evidence and curriculum alignment</h3><p className="text-xs text-slate-600">Each row is an evidence passage returned by Griffin. Expand it to inspect ranked curriculum matches.</p></div>
                      <Badge variant="secondary">{matched.length} matched · {evidence.length - matched.length} unmatched</Badge>
                    </div>
                    {evidence.length ? (
                      <div className="max-h-[760px] space-y-2 overflow-y-auto pr-1">
                        {evidence.map((item, evidenceIndex) => {
                          const matches = Array.isArray(item.matches) ? item.matches.map(readObject) : [];
                          const probabilities: Record<string, unknown>[] = Array.isArray(item.prob_results)
                            ? (item.prob_results as unknown[]).map(readObject)
                            : [];
                          const metrics = readObject(item.metrics);
                          const primary = Object.keys(readObject(item.primary_match)).length
                            ? readObject(item.primary_match)
                            : matches[0] ?? {};
                          const score = asNumber(primary.alignment_score);
                          const source = displayText(item.evidence ?? item.sentence ?? item.input);
                          const location = [item.chapter_title || item.chapter, item.section_title || item.section, item.page_number || item.page ? `Page ${item.page_number || item.page}` : null].filter(Boolean).join(" · ");
                          return (
                            <details key={String(item.id ?? evidenceIndex)} className="rounded-[14px] border border-white/65 bg-white/25 p-3">
                              <summary className="cursor-pointer list-none">
                                <div className="flex flex-wrap items-start justify-between gap-3">
                                  <div className="min-w-0 flex-1">
                                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-600">Evidence {String(item.id ?? evidenceIndex + 1)} · {location || "Source location unavailable"}</p>
                                    <p className="mt-1 line-clamp-3 text-[13px] leading-5 text-slate-900">{source}</p>
                                    <p className="mt-2 text-xs text-slate-700">{matches.length ? `${matches.length} curriculum candidates` : "No curriculum candidates returned"}</p>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <p className="text-lg font-semibold tabular-nums">{score === null ? "N/A" : formatPercent(score)}</p>
                                    <p className="text-[11px] text-slate-600">Top alignment</p>
                                  </div>
                                </div>
                              </summary>
                              <div className="mt-3 space-y-3 border-t border-slate-900/10 pt-3">
                                <blockquote className="rounded-lg border-l-2 border-slate-500 bg-white/40 px-3 py-2 text-[13px] leading-6 text-slate-800">{source}</blockquote>
                                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
                                  {(typeof item.status === "string" || typeof item.status === "number") && <Badge variant="outline">{displayText(item.status)} match</Badge>}
                                  {asNumber(item.significance) !== null && <span>Significance indicator: {formatPercent(item.significance)}</span>}
                                </div>
                                {Object.keys(metrics).length > 0 && (
                                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                                    {[
                                      ["Top score", metrics.top_score],
                                      ["Second score", metrics.second_score],
                                      ["Margin", metrics.margin],
                                      ["Entropy", metrics.entropy],
                                      ["Normalised entropy", metrics.normalized_entropy],
                                    ].map(([label, value]) => <div key={String(label)} className="rounded-lg border border-slate-200/80 bg-white/45 p-2"><p className="text-[10px] text-slate-600">{String(label)}</p><p className="mt-1 text-xs font-semibold tabular-nums text-slate-900">{asNumber(value) === null ? "N/A" : Number(value).toFixed(3)}</p></div>)}
                                  </div>
                                )}
                                {matches.length > 0 ? (
                                  <div className="overflow-x-auto rounded-lg border border-slate-200/80 bg-white/45">
                                    <table className="w-full min-w-[620px] text-left text-xs">
                                      <thead className="bg-slate-100/80 text-slate-600"><tr><th className="px-3 py-2">Rank</th><th className="px-3 py-2">Subject / unit / topic</th><th className="px-3 py-2 text-right">Topic</th><th className="px-3 py-2 text-right">Unit</th><th className="px-3 py-2 text-right">Subject</th><th className="px-3 py-2 text-right">Alignment</th><th className="px-3 py-2 text-right">Probability</th></tr></thead>
                                      <tbody className="divide-y divide-slate-200/80">{matches.map((match, matchIndex) => (
                                        <tr key={String(match.record_id ?? matchIndex)}>
                                          <td className="px-3 py-2 tabular-nums">{matchIndex + 1}</td>
                                          <td className="px-3 py-2"><p className="font-semibold text-slate-900">{displayText(match.topic)}</p><p className="mt-0.5 text-slate-600">{displayText(match.subject)} · {displayText(match.unit_name || match.unit)}</p><p className="text-[10px] text-slate-500">{displayText(match.subject_code)} {match.semester ? `· Semester ${String(match.semester)}` : ""}</p></td>
                                          <td className="px-3 py-2 text-right tabular-nums">{formatPercent(match.topic_score)}</td>
                                          <td className="px-3 py-2 text-right tabular-nums">{formatPercent(match.unit_score)}</td>
                                          <td className="px-3 py-2 text-right tabular-nums">{formatPercent(match.subject_score)}</td>
                                          <td className="px-3 py-2 text-right font-semibold tabular-nums">{formatPercent(match.alignment_score)}</td>
                                          <td className="px-3 py-2 text-right tabular-nums">{(() => {
                                            const probability = probabilities.find((candidate: Record<string, unknown>) =>
                                              (candidate.record_id != null && String(candidate.record_id) === String(match.record_id)) ||
                                              (candidate.topic === match.topic && candidate.subject === match.subject)
                                            );
                                            return probability ? formatPercent(probability.probability_percent ?? probability.probability) : "N/A";
                                          })()}</td>
                                        </tr>
                                      ))}</tbody>
                                    </table>
                                  </div>
                                ) : <p className="text-xs text-slate-600">Griffin did not return a curriculum match for this evidence passage.</p>}
                              </div>
                            </details>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-xl border border-dashed border-slate-300 px-5 py-10 text-center text-sm text-slate-600">The evaluation completed, but the Griffin response contained no evidence rows.</div>
                    )}
                  </section>

                  <details className="rounded-[14px] border border-white/65 bg-white/20 p-3">
                    <summary className="cursor-pointer text-sm font-medium">Raw Griffin response</summary>
                    <pre className="mt-3 max-h-[520px] overflow-auto whitespace-pre-wrap break-words rounded-lg bg-slate-950/[0.04] p-3 text-[11px] leading-5 text-slate-700">{JSON.stringify(payload, null, 2)}</pre>
                  </details>
                </CardContent>
              </Card>
            );
          }) : (
            <Card><CardContent className="py-12 text-center"><Activity className="mx-auto mb-3 size-7 text-slate-700" /><p className="font-medium">{phase === "processing" ? "Evaluation in progress" : phase === "error" ? "Evaluation could not be completed" : "No evaluation results yet"}</p><p className="mt-1 text-[14px] text-slate-700">{phase === "processing" ? step : phase === "error" ? notice || "Review the processing timeline and retry." : "Complete the curriculum and report upload steps, then run Griffin to populate evidence results."}</p>{phase !== "processing" && <Button className="mt-4" variant="outline" onClick={() => setTab("setup")}>Go to evaluation setup</Button>}</CardContent></Card>
          )}
          {events.length > 0 && <Card><CardHeader><CardTitle>Processing timeline</CardTitle><CardDescription>Recent events received from Griffin.</CardDescription></CardHeader><CardContent className="space-y-2">{events.map((event, index) => <div key={`${index}-${event.step ?? event.current_step ?? "event"}`} className="flex items-start gap-3 border-b border-border pb-2 last:border-0"><Clock3 className="mt-0.5 size-4 text-slate-700" /><div><p className="text-sm font-medium">{String(event.current_step || event.step || event.status || "Pipeline event")}</p><p className="text-[13px] text-slate-700">{String(event.detail || "")}</p></div></div>)}</CardContent></Card>}
        </div>
      )}

      {notice && tab !== "setup" && <div role="alert" className="ios-error-callout rounded-[16px] px-4 py-3 text-[14px]">{notice}</div>}
      <footer className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-slate-700"><span className="inline-flex items-center gap-2"><BrainCircuit className="size-3.5" /> Griffin curriculum and report engine</span><span>Authenticated Kairos session · Provider credentials remain server-side</span></footer>
    </div>
  );
}
