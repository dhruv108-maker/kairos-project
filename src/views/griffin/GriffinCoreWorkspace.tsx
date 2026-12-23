import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { Activity, ArrowRight, BookOpen, BrainCircuit, CheckCircle2, Clock3, FileText, FolderKanban, LoaderCircle, ShieldCheck, UploadCloud, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { griffinApi, type GriffinEvaluationEvent, type GriffinResultsResponse } from "@/api/griffin";

const MAX_FILE_BYTES = 25 * 1024 * 1024;
type Tab = "new" | "overview" | "history";

function formatSize(size: number) {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function GriffinCoreWorkspace() {
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [report, setReport] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tab, setTab] = useState<Tab>("new");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<"idle" | "uploading" | "processing" | "complete" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [step, setStep] = useState("Waiting for a report");
  const [jobId, setJobId] = useState<string | null>(null);
  const [results, setResults] = useState<GriffinResultsResponse | null>(null);
  const [notice, setNotice] = useState("");
  const [connected, setConnected] = useState<boolean | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let active = true;
    griffinApi.status().then(() => { if (active) setConnected(true); })
      .catch(() => { if (active) setConnected(false); });
    return () => { active = false; abortRef.current?.abort(); };
  }, []);

  const ready = Boolean(name.trim() && report);
  const readiness = useMemo(() => [
    { label: "Evaluation name provided", done: Boolean(name.trim()) },
    { label: "Student report attached", done: Boolean(report) },
    { label: "Griffin service reachable", done: connected === true },
  ], [name, report, connected]);

  const selectFile = (file?: File) => {
    setNotice("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") || (file.type && file.type !== "application/pdf" && file.type !== "application/octet-stream")) {
      setNotice("Only PDF reports are accepted.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setNotice("The PDF report must be 25 MB or smaller.");
      return;
    }
    setReport(file);
    setResults(null);
    setJobId(null);
    setStatus("idle");
    setProgress(0);
  };

  const onChoose = (event: ChangeEvent<HTMLInputElement>) => {
    selectFile(event.target.files?.[0]);
    event.target.value = "";
  };
  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    selectFile(event.dataTransfer.files?.[0]);
  };

  const submit = async () => {
    if (!ready || busy || !report) return;
    setBusy(true);
    setNotice("");
    setStatus("uploading");
    setStep("Uploading report to Griffin");
    setProgress(2);
    try {
      const uploaded = await griffinApi.uploadReport(report);
      if (!uploaded.job_id) throw new Error("Griffin did not return an evaluation job ID.");
      setJobId(uploaded.job_id);
      setStatus("processing");
      setStep("Starting evaluation");
      setProgress(5);
      await griffinApi.startEvaluation(uploaded.job_id);
      const controller = new AbortController();
      abortRef.current = controller;
      await griffinApi.listenEvaluationEvents(
        uploaded.job_id,
        (event: GriffinEvaluationEvent) => {
          setProgress(Math.max(0, Math.min(100, Number(event.progress) || 0)));
          setStep(event.detail || event.step || "Processing");
        },
        () => {
          void griffinApi.getResults(uploaded.job_id).then((payload) => {
            setResults(payload);
            setStatus("complete");
            setProgress(100);
            setStep("Evaluation completed");
          }).catch((error: unknown) => {
            setStatus("error");
            setNotice(error instanceof Error ? error.message : "Unable to retrieve Griffin results.");
          });
        },
        (error) => {
          setStatus("error");
          setNotice(error.message);
        },
        controller.signal,
      );
    } catch (error) {
      setStatus("error");
      setNotice(error instanceof Error ? error.message : "Unable to submit the report to Griffin.");
    } finally {
      setBusy(false);
    }
  };

  const startNew = () => {
    abortRef.current?.abort();
    setReport(null);
    setName("");
    setInstitution("");
    setJobId(null);
    setResults(null);
    setStatus("idle");
    setProgress(0);
    setStep("Waiting for a report");
    setNotice("");
    setTab("new");
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-primary"><BrainCircuit className="size-4" /> Griffin intelligence engine</div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Griffin Core</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Upload a student report, run Griffin inference and inspect the returned evaluation evidence.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-xs text-muted-foreground">
          <span className={`size-2 rounded-full ${connected ? "bg-emerald-500" : connected === false ? "bg-rose-500" : "bg-amber-500"}`} />
          {connected === true ? "Griffin connected" : connected === false ? "Griffin unavailable" : "Checking Griffin"}
        </div>
      </header>

      <div className="flex flex-wrap gap-1 border-b border-border">
        {([["new", "New evaluation", UploadCloud], ["overview", "Overview", Activity], ["history", "Evaluation history", FolderKanban]] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setTab(id)} className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm transition-colors ${tab === id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>

      {tab === "new" && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            <Card>
              <CardHeader><CardTitle>Evaluation details</CardTitle><CardDescription>Provide the context used to label this evaluation.</CardDescription></CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2"><label htmlFor="griffin-evaluation-name" className="text-sm font-medium">Evaluation name <span className="text-destructive">*</span></label><Input id="griffin-evaluation-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="e.g. Internship report evaluation" maxLength={160} /></div>
                <div className="space-y-2 sm:col-span-2"><label htmlFor="griffin-institution" className="text-sm font-medium">Institution / department <span className="text-muted-foreground">(optional)</span></label><Input id="griffin-institution" value={institution} onChange={(event) => setInstitution(event.target.value)} placeholder="Institution or academic department" maxLength={160} /></div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader><div className="flex items-center gap-2"><span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><FileText className="size-4" /></span><div><CardTitle>Student report</CardTitle><CardDescription>Upload one PDF report for this Griffin evaluation.</CardDescription></div><Badge variant="outline" className="ml-auto">Required</Badge></div></CardHeader>
              <CardContent>
                {report ? (
                  <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-background text-primary"><FileText className="size-5" /></span>
                    <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{report.name}</p><p className="text-xs text-muted-foreground">PDF · {formatSize(report.size)}</p></div>
                    <Button size="icon" variant="ghost" aria-label="Remove report" onClick={() => setReport(null)}><X className="size-4" /></Button>
                  </div>
                ) : (
                  <label onDragEnter={(event) => { event.preventDefault(); setDragging(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { event.preventDefault(); setDragging(false); }} onDrop={onDrop}
                    className={`flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors ${dragging ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30"}`}>
                    <input type="file" accept=".pdf,application/pdf" className="sr-only" onChange={onChoose} />
                    <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><UploadCloud className="size-5" /></span>
                    <span className="text-sm font-medium">Drop PDF here or browse files</span>
                    <span className="mt-1 text-xs text-muted-foreground">PDF only · Maximum 25 MB</span>
                  </label>
                )}
              </CardContent>
            </Card>

            {notice && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{notice}</div>}

            {(status === "uploading" || status === "processing" || status === "complete") && (
              <Card><CardContent className="space-y-3 pt-5">
                <div className="flex items-center justify-between gap-3"><div className="flex items-center gap-2 text-sm font-medium">{status === "complete" ? <CheckCircle2 className="size-4 text-emerald-600" /> : <LoaderCircle className="size-4 animate-spin text-primary" />}{step}</div><span className="font-mono text-sm tabular-nums">{progress}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} /></div>
                {jobId && <p className="text-xs text-muted-foreground">Job ID: <span className="font-mono">{jobId}</span></p>}
                {status === "complete" && <Badge variant="outline" className="text-emerald-700">Results received from Griffin</Badge>}
              </CardContent></Card>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">{report ? "1/1 source document selected" : "Waiting for source document"}</div>
              {status === "complete" ? <Button onClick={startNew}>Start another evaluation</Button> : <Button disabled={!ready || busy || connected === false} onClick={() => void submit()}>{busy ? "Submitting…" : "Start evaluation"}<ArrowRight className="size-4" /></Button>}
            </div>
          </div>

          <aside className="space-y-4">
            <Card><CardHeader><CardTitle>Evaluation readiness</CardTitle><CardDescription>Required information before submission.</CardDescription></CardHeader><CardContent className="space-y-3">{readiness.map((item) => <div key={item.label} className="flex items-center gap-2 text-sm"><CheckCircle2 className={`size-4 ${item.done ? "text-emerald-600" : "text-muted-foreground/40"}`} /><span className={item.done ? "" : "text-muted-foreground"}>{item.label}</span></div>)}</CardContent></Card>
            <Card><CardHeader><CardTitle>Evaluation pipeline</CardTitle><CardDescription>Live progress is provided by Griffin.</CardDescription></CardHeader><CardContent className="space-y-3">{["Upload source report", "Extract report evidence", "Run curriculum alignment", "Prepare evaluation results"].map((label, index) => <div key={label} className="flex items-center gap-3 text-sm text-muted-foreground"><span className="flex size-6 items-center justify-center rounded-full border border-border text-[11px]">{index + 1}</span>{label}</div>)}</CardContent></Card>
            <div className="rounded-xl border border-border bg-muted/30 p-4"><div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-primary" /> Evidence-first evaluation</div><p className="mt-2 text-xs leading-5 text-muted-foreground">Use source-grounded findings as decision support. Academic outcomes should remain subject to faculty review.</p></div>
          </aside>
        </div>
      )}

      {tab === "overview" && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Card><CardContent className="flex items-center gap-3 pt-5"><FolderKanban className="size-5 text-primary" /><div><p className="text-xs text-muted-foreground">Current evaluation</p><p className="text-sm font-semibold">{name || "Not started"}</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 pt-5"><Activity className="size-5 text-primary" /><div><p className="text-xs text-muted-foreground">Evaluation status</p><p className="text-sm font-semibold capitalize">{status}</p></div></CardContent></Card>
          <Card><CardContent className="flex items-center gap-3 pt-5"><BookOpen className="size-5 text-primary" /><div><p className="text-xs text-muted-foreground">Institution</p><p className="text-sm font-semibold">{institution || "Not specified"}</p></div></CardContent></Card>
          {results && <Card className="sm:col-span-3"><CardHeader><CardTitle>Returned Griffin payload</CardTitle><CardDescription>Raw result payload returned by the configured Griffin evaluation API.</CardDescription></CardHeader><CardContent><pre className="max-h-[480px] overflow-auto rounded-lg bg-muted p-4 text-xs">{JSON.stringify(results, null, 2)}</pre></CardContent></Card>}
        </div>
      )}

      {tab === "history" && <Card><CardContent className="py-10 text-center"><Clock3 className="mx-auto mb-3 size-7 text-muted-foreground" /><p className="font-medium">History endpoint not yet available</p><p className="mt-1 text-sm text-muted-foreground">This deployment currently exposes per-job upload, evaluation, event and result operations. A persisted history API is not part of the confirmed upstream contract.</p></CardContent></Card>}
      <Separator />
      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span className="inline-flex items-center gap-2"><BrainCircuit className="size-3.5" /> Griffin inference via Kairos API</span><span>Authenticated session · Server-side provider credentials</span></footer>
    </div>
  );
}
