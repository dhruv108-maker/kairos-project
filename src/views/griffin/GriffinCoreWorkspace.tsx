import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  Activity, ArrowRight, BookOpen, BrainCircuit, CheckCircle2, Clock3, FileText,
  FolderKanban, LoaderCircle, RefreshCw, ShieldCheck, Trash2, UploadCloud, X,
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
} from "@/api/griffin";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_REPORTS = 30;
type Tab = "setup" | "curriculum" | "results";

function formatSize(size: number) {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
interface GriffinUnitMapping {
  unit_id: string;
  unit_name?: string;
  coverage_percentage?: number;
  topics_missing?: string[];
  evidence_count?: number;
  average_confidence?: number;
}
interface GriffinTopicMapping {
  topic_id: string;
  topic_name?: string;
  unit_id?: string;
  matched?: boolean;
  confidence?: number;
  evidence_count?: number;
  supporting_pages?: number[];
  supporting_headings?: string[];
}
interface GriffinEvidenceItem {
  evidence_id: string;
  heading?: string;
  page_number?: number;
  similarity_score?: number;
  validation_score?: number;
}
function readObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function asNumber(value: unknown): number | null {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

export default function GriffinCoreWorkspace() {
  const { account } = useAuth();
  const roleSet = useMemo(() => new Set((account?.roles ?? []).map((role) => role.toUpperCase())), [account]);
  const canBatchEvaluate = ["FACULTY", "INSTITUTION_ADMIN", "ADMIN", "PLATFORM_ADMIN"].some((role) => roleSet.has(role));
  const studentOnly = roleSet.has("STUDENT") && !canBatchEvaluate;
  const maxReportsForRole = studentOnly ? 1 : MAX_REPORTS;
  const [title, setTitle] = useState("Academic Curriculum and Report Evaluation");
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
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState<boolean | null>(null);
  const [events, setEvents] = useState<GriffinEvaluationEvent[]>([]);
  const [topicQuery, setTopicQuery] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const curriculumInput = useRef<HTMLInputElement>(null);
  const reportsInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (studentOnly && account?.full_name) setStudentName(account.full_name);
  }, [studentOnly, account?.full_name]);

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

  const totalBytes = reportFiles.reduce((total, file) => total + file.size, curriculumFile?.size ?? 0);
  const canStart = Boolean(title.trim() && curriculumFile && reportFiles.length && connected !== false && !busy && phase !== "processing");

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
        const created = await griffinApi.createWorkspace(workspaceTitle.slice(0, 255));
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
  const summary = resultRows.length ? readObject(resultRows[0].griffin_result) : {};
  const overall = readObject(summary.overall_summary);
  const averageMetric = (key: "coverage_pct" | "confidence_score") => {
    const values = resultRows.map((row) => asNumber(row[key])).filter((value): value is number => value !== null);
    return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null;
  };
  const coverage = resultRows.length > 1 ? averageMetric("coverage_pct") : asNumber(overall.overall_coverage_pct ?? resultRows[0]?.coverage_pct);
  const confidence = resultRows.length > 1 ? averageMetric("confidence_score") : asNumber(overall.overall_confidence ?? resultRows[0]?.confidence_score);

  return (
    <div className="kairos-workspace mx-auto w-full max-w-7xl space-y-7 ios-fade-up">
      <header className="ios-liquid-glass rounded-[26px] p-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.06em] text-slate-700"><BrainCircuit className="size-4" /> Griffin academic intelligence</div>
          <h1 className="text-[28px] font-bold leading-tight tracking-[-0.03em] text-slate-950 md:text-[32px]">Curriculum & Report Evaluation</h1>
          <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-slate-800">Build an evidence-grounded evaluation from an institutional curriculum and one or more student reports. Griffin extracts the curriculum, maps report evidence and returns traceable findings.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-white/70 bg-white/55 px-3 py-2.5 text-[13px] text-slate-800 backdrop-blur-xl">
          <span className={`size-2 rounded-full ${connected ? "bg-emerald-500" : connected === false ? "bg-rose-500" : "bg-amber-500"}`} />
          {connected === true ? "Griffin Academic API ready" : connected === false ? "Griffin Academic API unavailable" : "Checking Griffin Academic API"}
        </div>
      </header>

      <div className="inline-flex w-fit max-w-full flex-wrap gap-1 rounded-[16px] border border-white/70 bg-white/45 p-1 backdrop-blur-xl">
        {([["setup", "Evaluation setup", FolderKanban], ["curriculum", "Curriculum structure", BookOpen], ["results", "Evidence & results", Activity]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`inline-flex min-h-10 items-center gap-2 rounded-[12px] border border-transparent px-4 py-2 text-[14px] transition-all duration-200 ease-out ${tab === id ? "bg-white/90 font-semibold text-slate-950 shadow-xs" : "text-slate-700 hover:bg-white/40 hover:text-slate-950"}`}>
            <Icon className="size-4" />{label}
            {id === "results" && resultRows.length > 0 && <Badge variant="secondary">{resultRows.length}</Badge>}
          </button>
        ))}
      </div>

      {tab === "setup" && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            <Card>
              <CardHeader><CardTitle>Evaluation details</CardTitle><CardDescription>Define the academic review context before adding source documents.</CardDescription></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2"><label htmlFor="griffin-title" className="text-[14px] font-semibold text-slate-800">Evaluation title <span className="text-destructive">*</span></label><Input id="griffin-title" value={title} onChange={(event) => setTitle(event.target.value)} maxLength={255} placeholder="e.g. BSc Data Science curriculum alignment" disabled={Boolean(workspaceId)} /></div>
                <div className="space-y-2"><label htmlFor="griffin-institution" className="text-[14px] font-semibold text-slate-800">Institution / department</label><Input id="griffin-institution" value={institution} onChange={(event) => setInstitution(event.target.value)} maxLength={160} placeholder="University / department" /></div>
                <div className="space-y-2"><label htmlFor="griffin-student" className="text-[14px] font-semibold text-slate-800">Student name <span className="text-muted-foreground">(optional)</span></label><Input id="griffin-student" value={studentOnly ? account?.full_name ?? "" : studentName} onChange={(event) => setStudentName(event.target.value)} maxLength={160} disabled={studentOnly || reportFiles.length > 1} placeholder={reportFiles.length > 1 ? "Candidate identity extracted per report" : "Candidate name for report labels"} /></div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><div className="flex items-center gap-2"><span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><BookOpen className="size-4" /></span><div><CardTitle>Institutional curriculum</CardTitle><CardDescription>One authoritative curriculum or syllabus PDF anchors the evaluation.</CardDescription></div><Badge variant="outline" className="ml-auto">Required</Badge></div></CardHeader>
              <CardContent>
                {curriculum ? (
                  <div className="flex items-center gap-3 rounded-[14px] border border-emerald-500/30 bg-emerald-500/10 p-4">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-background text-emerald-700"><CheckCircle2 className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{curriculum.filename}</p><p className="text-[13px] text-slate-700">{curriculum.total_units} units · {curriculum.total_topics} extracted topics</p></div>
                    <Badge variant="secondary">Extracted</Badge>
                  </div>
                ) : curriculumFile ? (
                  <div className="flex items-center gap-3 rounded-[14px] border border-white/60 bg-white/30 p-4">
                    <FileText className="size-5 text-primary" />
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{curriculumFile.name}</p><p className="text-[13px] text-slate-700">PDF · {formatSize(curriculumFile.size)}</p></div>
                    <Button size="icon" variant="ghost" aria-label="Remove curriculum" disabled={busy || Boolean(workspaceId)} onClick={() => setCurriculumFile(null)}><X className="size-4" /></Button>
                  </div>
                ) : (
                  <label onDragEnter={(event) => { event.preventDefault(); setDragTarget("curriculum"); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); setDragTarget(null); }} onDrop={(event) => onDrop(event, "curriculum")}
                    className={`ios-dropzone flex min-h-40 cursor-pointer flex-col items-center justify-center p-5 text-center ${dragTarget === "curriculum" ? "border-[#007AFF] bg-white/55" : "border-slate-400/50 hover:border-[#007AFF] hover:bg-white/55"}`}>
                    <input ref={curriculumInput} type="file" accept=".pdf,application/pdf" className="sr-only" onChange={onCurriculumChange} />
                    <UploadCloud className="mb-2 size-6 text-muted-foreground" />
                    <span className="text-sm font-medium">Drop curriculum PDF or browse</span>
                    <span className="mt-1 text-[13px] text-slate-700">PDF only · Maximum 25 MB</span>
                  </label>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader><div className="flex items-center gap-2"><span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileText className="size-4" /></span><div><CardTitle>Student reports</CardTitle><CardDescription>Add individual reports for single or batch evaluation.</CardDescription></div><Badge variant="outline" className="ml-auto">Required</Badge></div></CardHeader>
              <CardContent className="space-y-4">
                <label onDragEnter={(event) => { event.preventDefault(); setDragTarget("reports"); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); setDragTarget(null); }} onDrop={(event) => onDrop(event, "reports")}
                  className={`ios-dropzone flex min-h-36 cursor-pointer flex-col items-center justify-center p-5 text-center ${dragTarget === "reports" ? "border-[#007AFF] bg-white/55" : "border-slate-400/50 hover:border-[#007AFF] hover:bg-white/55"}`}>
                  <input ref={reportsInput} type="file" accept=".pdf,application/pdf" multiple={!studentOnly} className="sr-only" onChange={onReportsChange} />
                  <UploadCloud className="mb-2 size-6 text-muted-foreground" />
                  <span className="text-sm font-medium">Drop report PDFs or browse multiple files</span>
                  <span className="mt-1 text-[13px] text-slate-700">{studentOnly ? "One personal report only · 25 MB maximum" : "Up to 30 reports · 25 MB each · 100 MB combined"}</span>
                </label>
                {(reportFiles.length > 0 || reports.length > 0) && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-[13px] text-slate-700"><span>{reports.length ? "Reports uploaded to Griffin" : "Selected reports"}</span><span>{reports.length || reportFiles.length} / {maxReportsForRole}</span></div>
                    {(reports.length ? reports : reportFiles).map((item) => {
                      const name = "filename" in item ? item.filename : item.name;
                      const key = "id" in item ? item.id : `${item.name}-${item.lastModified}`;
                      return <div key={key} className="flex items-center gap-3 rounded-[14px] border border-white/60 bg-white/25 px-3 py-3"><FileText className="size-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 truncate text-sm">{name}</span>{"size" in item && <span className="text-[13px] text-slate-700">{formatSize(item.size)}</span>}{!reports.length && <Button size="icon" variant="ghost" aria-label={`Remove ${name}`} disabled={busy || Boolean(workspaceId)} onClick={() => setReportFiles((previous) => previous.filter((file) => file !== item))}><Trash2 className="size-4" /></Button>}</div>;
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {notice && <div role="alert" className="ios-error-callout rounded-[16px] px-4 py-3 text-[14px]">{notice}</div>}

            {(busy || phase === "processing" || phase === "complete") && (
              <Card><CardContent className="space-y-3 pt-5">
                <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-medium">{phase === "complete" ? <CheckCircle2 className="size-4 text-emerald-600" /> : <LoaderCircle className="size-4 animate-spin text-primary" />}{step}</div><span className="font-mono text-sm tabular-nums">{Math.round(progress)}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>
                {workspaceId && <p className="text-[13px] text-slate-700">Workspace: <span className="font-mono">{workspaceId}</span></p>}
                {jobId && <p className="text-[13px] text-slate-700">Evaluation job: <span className="font-mono">{jobId}</span></p>}
              </CardContent></Card>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 ios-liquid-glass rounded-[20px] p-4">
              <div className="text-[13px] text-slate-700">{curriculumFile ? "Curriculum ready" : "Curriculum required"} · {reportFiles.length} report{reportFiles.length === 1 ? "" : "s"} selected · {formatSize(totalBytes)} total</div>
              {phase === "complete" ? <Button onClick={resetEvaluation} variant="outline">New evaluation</Button> : <Button disabled={!canStart} onClick={() => void startEvaluation()}>{busy ? "Preparing evaluation…" : phase === "processing" ? "Evaluation running…" : "Run Griffin evaluation"}<ArrowRight className="size-4" /></Button>}
            </div>
          </div>

          <aside className="space-y-4">
            <Card><CardHeader><CardTitle>Readiness checklist</CardTitle><CardDescription>All required sources must be present.</CardDescription></CardHeader><CardContent className="space-y-3">{readiness.map((item) => <div key={item.label} className="flex items-center gap-2 text-sm"><CheckCircle2 className={`size-4 ${item.done ? "text-emerald-600" : "text-muted-foreground/40"}`} /><span className={item.done ? "" : "text-muted-foreground"}>{item.label}</span></div>)}</CardContent></Card>
            {connected === false && <div role="alert" className="ios-warning-callout rounded-[20px] p-4"><p className="text-sm font-semibold">Academic evaluation API is not ready</p><p className="mt-2 text-[14px] leading-relaxed text-amber-950">The generic Griffin inference endpoint is separate from the curriculum and report engine. Configure <code>GRIFFIN_EVALUATION_BASE_URL</code> to the full Griffin Academic API host, with its database available, before starting evaluations.</p></div>}
            <Card><CardHeader><CardTitle>Evaluation pipeline</CardTitle><CardDescription>Stages reported by Griffin's backend.</CardDescription></CardHeader><CardContent className="space-y-3">{["Create evaluation workspace", "Extract curriculum units and topics", "Ingest student report documents", "Align evidence against curriculum", "Generate traceable results"].map((label, index) => <div key={label} className="flex items-center gap-3 text-[14px] text-slate-700"><span className="flex size-6 items-center justify-center rounded-full border border-border text-[11px]">{index + 1}</span>{label}</div>)}</CardContent></Card>
            <div className="rounded-xl border border-border bg-muted/30 p-4"><div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-primary" /> Evidence-first assessment</div><p className="mt-2 text-[14px] leading-relaxed text-slate-700">Griffin's findings are decision support. Faculty review remains responsible for academic judgement and final sign-off.</p></div>
            {workspaceId && <Button variant="outline" className="w-full" onClick={resetEvaluation}><RefreshCw className="size-4" /> Start over</Button>}
          </aside>
        </div>
      )}

      {tab === "curriculum" && (
        <div className="space-y-4">
          {curriculum ? <div className="space-y-4"><Card><CardHeader><CardTitle>{curriculum.title}</CardTitle><CardDescription>{curriculum.filename}</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-3"><div className="rounded-xl border p-4"><p className="text-[13px] text-slate-700">Extracted units</p><p className="mt-1 text-2xl font-semibold tabular-nums">{curriculum.total_units}</p></div><div className="rounded-xl border p-4"><p className="text-[13px] text-slate-700">Extracted topics</p><p className="mt-1 text-2xl font-semibold tabular-nums">{curriculum.total_topics}</p></div><div className="rounded-xl border p-4"><p className="text-[13px] text-slate-700">Curriculum record</p><p className="mt-1 truncate font-mono text-xs">{curriculum.id}</p></div></CardContent></Card>{curriculumPreview?.units?.length ? <Card><CardHeader><CardTitle>Extracted curriculum outline</CardTitle><CardDescription>Units and topics parsed from the uploaded source document.</CardDescription></CardHeader><CardContent className="space-y-3">{curriculumPreview.units.map((unit) => <details key={unit.id} className="rounded-[14px] border border-white/60 bg-white/20 p-3" open={curriculumPreview.units.length <= 4}><summary className="cursor-pointer text-sm font-medium">Unit {unit.unit_number}: {unit.unit_title}<span className="ml-2 text-xs font-normal text-muted-foreground">{unit.topics.length} topics</span></summary>{unit.description && <p className="mt-2 text-[13px] text-slate-700">{unit.description}</p>}<ul className="mt-3 space-y-2">{unit.topics.map((topic) => <li key={topic.id} className="flex gap-2 text-sm"><span className="font-mono text-[13px] text-slate-700">{topic.code || "•"}</span><span>{topic.title}</span></li>)}</ul></details>)}</CardContent></Card> : <Card><CardContent className="py-6 text-[14px] text-slate-700">Griffin returned curriculum totals, but a structured outline preview was not available for this document.</CardContent></Card>}</div> : <Card><CardContent className="py-12 text-center"><BookOpen className="mx-auto mb-3 size-7 text-muted-foreground" /><p className="font-medium">No curriculum extracted yet</p><p className="mt-1 text-[14px] text-slate-700">Upload a curriculum PDF and run the preparation stage to view extracted structure.</p><Button className="mt-4" variant="outline" onClick={() => setTab("setup")}>Add curriculum</Button></CardContent></Card>}
        </div>
      )}

      {tab === "results" && (
        <div className="space-y-5">
          {resultRows.length > 0 ? (
            <>
              <div className="grid gap-4 sm:grid-cols-3">
                <Card><CardContent className="pt-5"><p className="text-[13px] text-slate-700">Overall curriculum coverage</p><p className="mt-1 text-3xl font-semibold tabular-nums">{coverage === null ? "N/A" : `${coverage.toFixed(1)}%`}</p></CardContent></Card>
                <Card><CardContent className="pt-5"><p className="text-[13px] text-slate-700">Model confidence</p><p className="mt-1 text-3xl font-semibold tabular-nums">{confidence === null ? "N/A" : `${(confidence <= 1 ? confidence * 100 : confidence).toFixed(1)}%`}</p></CardContent></Card>
                <Card><CardContent className="pt-5"><p className="text-[13px] text-slate-700">Reports evaluated</p><p className="mt-1 text-3xl font-semibold tabular-nums">{resultRows.length}</p></CardContent></Card>
              </div>
              {resultRows.map((result) => {
                const payload = readObject(result.griffin_result);
                const unitMapping = Array.isArray(payload.curriculum_mapping) ? payload.curriculum_mapping as GriffinUnitMapping[] : [];
                const topicMapping = Array.isArray(payload.topic_mapping) ? payload.topic_mapping as GriffinTopicMapping[] : [];
                const evidenceAnalysis = readObject(payload.evidence_analysis);
                const depth = readObject(payload.depth_and_significance);
                const coverageAnalysis = readObject(payload.coverage_analysis);
                const covered = Array.isArray(coverageAnalysis.covered_topics) ? coverageAnalysis.covered_topics as string[] : [];
                const partial = Array.isArray(coverageAnalysis.partially_covered_topics) ? coverageAnalysis.partially_covered_topics as string[] : [];
                const missing = Array.isArray(coverageAnalysis.uncovered_topics) ? coverageAnalysis.uncovered_topics as string[] : [];
                const strongestEvidence = Array.isArray(evidenceAnalysis.strongest_evidence) ? evidenceAnalysis.strongest_evidence as GriffinEvidenceItem[] : [];
                const weakestEvidence = Array.isArray(evidenceAnalysis.weakest_evidence) ? evidenceAnalysis.weakest_evidence as GriffinEvidenceItem[] : [];
                const filteredTopics = topicMapping.filter((topic) => {
                  const query = topicQuery.trim().toLowerCase();
                  return !query || [topic.topic_name, topic.unit_id, ...(topic.supporting_headings || [])]
                    .some((value) => String(value ?? "").toLowerCase().includes(query));
                });
                const evidenceGroups = [
                  { heading: "Strongest evidence", items: strongestEvidence },
                  { heading: "Evidence requiring review", items: weakestEvidence },
                ];
                return <Card key={result.id}><CardHeader><div className="flex flex-wrap items-start justify-between gap-3"><div><CardTitle>{result.report_name || "Student report"}</CardTitle><CardDescription>{result.student_name || "Student candidate"} · {result.overall_verdict || "Griffin evaluation"}</CardDescription></div><Badge variant="outline">{asNumber(result.coverage_pct) === null ? "Coverage unavailable" : `${Number(result.coverage_pct).toFixed(1)}% coverage`}</Badge></div></CardHeader><CardContent className="space-y-4">
                  <div className="grid gap-3 sm:grid-cols-3"><div className="rounded-[14px] border border-white/55 bg-white/20 p-3"><p className="text-[13px] text-slate-700">Covered topics</p><p className="text-xl font-semibold">{covered.length || "N/A"}</p></div><div className="rounded-[14px] border border-white/55 bg-white/20 p-3"><p className="text-[13px] text-slate-700">Partial coverage</p><p className="text-xl font-semibold">{partial.length || "N/A"}</p></div><div className="rounded-[14px] border border-white/55 bg-white/20 p-3"><p className="text-[13px] text-slate-700">Uncovered topics</p><p className="text-xl font-semibold">{missing.length || "N/A"}</p></div></div>
                  {Object.keys(depth).length > 0 && <div className="grid gap-3 sm:grid-cols-4">
                    {[
                      ["Breadth", depth.breadth_score],
                      ["Depth", depth.depth_score],
                      ["Evidence richness", depth.evidence_richness_pct],
                      ["Curriculum completeness", depth.curriculum_completeness_pct],
                    ].map(([label, value]) => <div key={String(label)} className="rounded-[14px] border border-white/60 bg-white/20 p-3"><p className="text-[13px] text-slate-700">{String(label)}</p><p className="mt-1 text-lg font-semibold tabular-nums">{asNumber(value) === null ? "N/A" : `${Number(value).toFixed(1)}${String(label).includes("richness") || String(label).includes("completeness") ? "%" : ""}`}</p></div>)}
                  </div>}
                  {unitMapping.length > 0 && <details className="rounded-[14px] border border-white/60 bg-white/20 p-3" open><summary className="cursor-pointer text-sm font-medium">Unit-level curriculum alignment ({unitMapping.length})</summary><div className="mt-3 space-y-4">{unitMapping.map((unit) => <div key={unit.unit_id} className="space-y-2"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">{unit.unit_name || unit.unit_id}</span><span className="text-xs tabular-nums text-muted-foreground">{asNumber(unit.coverage_percentage) === null ? "N/A" : `${Number(unit.coverage_percentage).toFixed(1)}%`}</span></div><div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, Number(unit.coverage_percentage) || 0))}%` }} /></div><div className="flex flex-wrap gap-2 text-[13px] text-slate-700"><span>{unit.evidence_count ?? 0} evidence items</span><span>·</span><span>{unit.average_confidence == null ? "Confidence N/A" : `Confidence ${Number(unit.average_confidence).toFixed(2)}`}</span></div>{Array.isArray(unit.topics_missing) && unit.topics_missing.length > 0 && <p className="text-xs text-amber-700">Gaps: {unit.topics_missing.join(", ")}</p>}</div>)}</div></details>}
                  {topicMapping.length > 0 && <details className="rounded-[14px] border border-white/60 bg-white/20 p-3" open><summary className="cursor-pointer text-sm font-medium">Topic evidence mapping ({topicMapping.length})</summary><div className="mt-3 space-y-3"><Input value={topicQuery} onChange={(event) => setTopicQuery(event.target.value)} placeholder="Filter topics, units or report headings…" /><div className="max-h-[520px] space-y-2 overflow-auto">{filteredTopics.map((topic) => <div key={topic.topic_id} className="rounded-[14px] border border-white/55 bg-white/20 p-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium">{topic.topic_name || topic.topic_id}</p><Badge variant={topic.matched ? "secondary" : "outline"}>{topic.matched ? "Evidence matched" : "No match"}</Badge></div><div className="mt-1 flex flex-wrap gap-2 text-[13px] text-slate-700"><span>Unit: {topic.unit_id}</span><span>·</span><span>{topic.evidence_count ?? 0} evidence items</span><span>·</span><span>Confidence {topic.confidence == null ? "N/A" : Number(topic.confidence).toFixed(2)}</span><span>·</span><span>Pages {(topic.supporting_pages || []).join(", ") || "None"}</span></div>{Array.isArray(topic.supporting_headings) && topic.supporting_headings.length > 0 && <p className="mt-2 text-[13px] text-slate-700">Headings: {topic.supporting_headings.join(" · ")}</p>}</div>)}</div></div></details>}
                  {(strongestEvidence.length > 0 || weakestEvidence.length > 0) && <details className="rounded-[14px] border border-white/60 bg-white/20 p-3"><summary className="cursor-pointer text-sm font-medium">Evidence quality review ({strongestEvidence.length + weakestEvidence.length} highlighted items)</summary><div className="mt-3 grid gap-4 md:grid-cols-2">{evidenceGroups.map(({ heading, items }) => <div key={heading} className="space-y-2"><p className="text-xs font-semibold">{heading}</p>{items.map((item) => <div key={item.evidence_id} className="rounded-[14px] border border-white/55 bg-white/20 p-3 text-xs"><p className="font-medium">{item.heading || item.evidence_id}</p><p className="mt-1 text-muted-foreground">Page {item.page_number ?? "N/A"} · Similarity {item.similarity_score == null ? "N/A" : Number(item.similarity_score).toFixed(2)} · Validation {item.validation_score == null ? "N/A" : Number(item.validation_score).toFixed(2)}</p></div>)}</div>)}</div></details>}
                  <details className="rounded-[14px] border border-white/60 bg-white/20 p-3"><summary className="cursor-pointer text-sm font-medium">Full evidence and reasoning payload</summary><pre className="mt-3 max-h-[520px] overflow-auto whitespace-pre-wrap break-words text-[13px] text-slate-700">{JSON.stringify(payload, null, 2)}</pre></details>
                </CardContent></Card>;
              })}
            </>
          ) : <Card><CardContent className="py-12 text-center"><Activity className="mx-auto mb-3 size-7 text-muted-foreground" /><p className="font-medium">{phase === "processing" ? "Evaluation in progress" : "No evaluation results yet"}</p><p className="mt-1 text-[14px] text-slate-700">{phase === "processing" ? step : "Complete the curriculum and report upload steps, then run Griffin to populate evidence results."}</p>{phase !== "processing" && <Button className="mt-4" variant="outline" onClick={() => setTab("setup")}>Go to evaluation setup</Button>}</CardContent></Card>}
          {events.length > 0 && <Card><CardHeader><CardTitle>Processing timeline</CardTitle><CardDescription>Recent events received from Griffin.</CardDescription></CardHeader><CardContent className="space-y-2">{events.map((event, index) => <div key={`${index}-${event.step ?? event.current_step ?? "event"}`} className="flex items-start gap-3 border-b border-border pb-2 last:border-0"><Clock3 className="mt-0.5 size-4 text-muted-foreground" /><div><p className="text-sm font-medium">{String(event.current_step || event.step || event.status || "Pipeline event")}</p><p className="text-[13px] text-slate-700">{String(event.detail || "")}</p></div></div>)}</CardContent></Card>}
        </div>
      )}

      {notice && tab !== "setup" && <div role="alert" className="ios-error-callout rounded-[16px] px-4 py-3 text-[14px]">{notice}</div>}
      <footer className="flex flex-wrap items-center justify-between gap-2 text-[13px] text-slate-700"><span className="inline-flex items-center gap-2"><BrainCircuit className="size-3.5" /> Griffin curriculum and report engine</span><span>Authenticated Kairos session · Provider credentials remain server-side</span></footer>
    </div>
  );
}
