import { useMemo, useState, type ChangeEvent, type DragEvent } from "react";
import {
  Activity, ArrowRight, BookOpen, BrainCircuit, CheckCircle2, CircleAlert,
  Clock3, Download, FileText, FolderKanban, Layers3, LoaderCircle, Search,
  ShieldCheck, Sparkles, UploadCloud, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";

type UploadSlot = "curriculum" | "studentReport";
type LocalFile = { file: File; id: string };
const ACCEPTED = [".pdf"];
const MAX_FILE_BYTES = 25 * 1024 * 1024;

function formatSize(size: number): string {
  return size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

export default function GriffinCoreWorkspace() {
  const [evaluationName, setEvaluationName] = useState("");
  const [institution, setInstitution] = useState("");
  const [curriculum, setCurriculum] = useState<LocalFile | null>(null);
  const [studentReport, setStudentReport] = useState<LocalFile | null>(null);
  const [dragging, setDragging] = useState<UploadSlot | null>(null);
  const [notice, setNotice] = useState("");
  const [activeTab, setActiveTab] = useState<"overview" | "new" | "history">("new");

  const canPrepare = Boolean(evaluationName.trim() && curriculum && studentReport);
  const selectedCount = Number(Boolean(curriculum)) + Number(Boolean(studentReport));

  const setSlotFile = (slot: UploadSlot, file?: File) => {
    setNotice("");
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".pdf") && file.type !== "application/pdf") {
      setNotice("Only PDF files are accepted in this evaluation intake.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setNotice("Each PDF must be 25 MB or smaller.");
      return;
    }
    const next = { id: crypto.randomUUID(), file };
    if (slot === "curriculum") setCurriculum(next);
    else setStudentReport(next);
  };

  const onDrop = (slot: UploadSlot) => (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(null);
    setSlotFile(slot, event.dataTransfer.files?.[0]);
  };

  const onChoose = (slot: UploadSlot) => (event: ChangeEvent<HTMLInputElement>) => {
    setSlotFile(slot, event.target.files?.[0]);
    event.target.value = "";
  };

  const removeFile = (slot: UploadSlot) => {
    if (slot === "curriculum") setCurriculum(null);
    else setStudentReport(null);
  };

  const readiness = useMemo(() => [
    { label: "Curriculum document selected", done: Boolean(curriculum) },
    { label: "Student report selected", done: Boolean(studentReport) },
    { label: "Evaluation name provided", done: Boolean(evaluationName.trim()) },
  ], [curriculum, studentReport, evaluationName]);

  const renderUpload = (slot: UploadSlot, title: string, description: string, selected: LocalFile | null) => {
    const Icon = slot === "curriculum" ? BookOpen : FileText;
    return (
      <Card className="min-w-0">
        <CardHeader>
          <div className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary"><Icon className="size-4" /></span>
            <div className="min-w-0">
              <CardTitle>{title}</CardTitle>
              <CardDescription>{description}</CardDescription>
            </div>
            <Badge variant="outline" className="ml-auto shrink-0">Required</Badge>
          </div>
        </CardHeader>
        <CardContent>
          {selected ? (
            <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/30 p-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-background text-primary"><FileText className="size-5" /></span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{selected.file.name}</p>
                <p className="text-xs text-muted-foreground">PDF · {formatSize(selected.file.size)}</p>
              </div>
              <Button size="icon" variant="ghost" aria-label={`Remove ${title}`} onClick={() => removeFile(slot)}><X className="size-4" /></Button>
            </div>
          ) : (
            <label
              onDragEnter={(event) => { event.preventDefault(); setDragging(slot); }}
              onDragOver={(event) => event.preventDefault()}
              onDragLeave={(event) => { event.preventDefault(); setDragging(null); }}
              onDrop={onDrop(slot)}
              className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed p-5 text-center transition-colors ${dragging === slot ? "border-primary bg-primary/5" : "border-border hover:border-primary/50 hover:bg-muted/30"}`}
            >
              <input type="file" accept=".pdf,application/pdf" className="sr-only" onChange={onChoose(slot)} />
              <span className="mb-3 flex size-11 items-center justify-center rounded-xl bg-muted text-muted-foreground"><UploadCloud className="size-5" /></span>
              <span className="text-sm font-medium">Drop PDF here or browse files</span>
              <span className="mt-1 text-xs text-muted-foreground">PDF only · Maximum 25 MB</span>
            </label>
          )}
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-xs font-medium uppercase tracking-[0.16em] text-primary"><BrainCircuit className="size-4" /> Griffin intelligence engine</div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Griffin Core</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Curriculum alignment and evidence-based student report evaluation, in a dedicated analysis workspace.</p>
        </div>
        <div className="flex items-center gap-2 rounded-full border border-border bg-card px-3 py-2 text-xs text-muted-foreground"><span className="size-2 rounded-full bg-amber-500" /> Evaluation pipeline not connected</div>
      </header>

      <div className="flex flex-wrap gap-1 border-b border-border">
        {([
          ["new", "New evaluation", UploadCloud],
          ["overview", "Overview", Activity],
          ["history", "Evaluation history", FolderKanban],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)} className={`inline-flex items-center gap-2 border-b-2 px-3 py-3 text-sm transition-colors ${activeTab === id ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground"}`}>
            <Icon className="size-4" />{label}
          </button>
        ))}
      </div>

      {activeTab === "new" && (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-5">
            <Card>
              <CardHeader>
                <CardTitle>Evaluation details</CardTitle>
                <CardDescription>Identify the institutional context for this comparison.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2 sm:col-span-2">
                  <label htmlFor="griffin-evaluation-name" className="text-sm font-medium">Evaluation name <span className="text-destructive">*</span></label>
                  <Input id="griffin-evaluation-name" value={evaluationName} onChange={(event) => setEvaluationName(event.target.value)} placeholder="e.g. B.Tech CSE Internship Alignment" maxLength={160} />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <label htmlFor="griffin-institution" className="text-sm font-medium">Institution / department <span className="text-muted-foreground">(optional)</span></label>
                  <Input id="griffin-institution" value={institution} onChange={(event) => setInstitution(event.target.value)} placeholder="Institution or academic department" maxLength={160} />
                </div>
              </CardContent>
            </Card>
            <div className="grid gap-5 lg:grid-cols-2">
              {renderUpload("curriculum", "Institutional curriculum", "Syllabus, programme structure and learning outcomes.", curriculum)}
              {renderUpload("studentReport", "Student report", "Internship, project or practical training report.", studentReport)}
            </div>
            <Card>
              <CardHeader>
                <CardTitle>Analysis scope</CardTitle>
                <CardDescription>The intended evaluation examines student evidence against the uploaded curriculum.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Curriculum structure extraction", "Identify programme, semester, subject, unit and topic hierarchy.", BookOpen],
                  ["Learning-outcome alignment", "Map report evidence to curriculum outcomes and competencies.", Layers3],
                  ["Evidence traceability", "Retain report excerpts and page references for each finding.", Search],
                  ["Gap and recommendation analysis", "Highlight missing evidence and potential curriculum gaps.", Sparkles],
                ].map(([title, description, Icon]) => {
                  const Glyph = Icon as typeof BookOpen;
                  return <div key={title as string} className="flex gap-3 rounded-lg border border-border p-3"><Glyph className="mt-0.5 size-4 shrink-0 text-primary" /><div><p className="text-sm font-medium">{title as string}</p><p className="mt-1 text-xs leading-5 text-muted-foreground">{description as string}</p></div></div>;
                })}
              </CardContent>
            </Card>
            {notice && <div role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">{notice}</div>}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
              <div className="text-xs text-muted-foreground">{selectedCount}/2 source documents selected</div>
              <Button disabled={!canPrepare} onClick={() => setNotice("The two-document intake is ready locally, but live curriculum-plus-report evaluation is not enabled. The Griffin Core backend contract must be implemented and verified before submission.")}>
                Prepare alignment evaluation <ArrowRight className="size-4" />
              </Button>
            </div>
          </div>

          <aside className="space-y-4">
            <Card>
              <CardHeader><CardTitle>Evaluation readiness</CardTitle><CardDescription>Required information before submission.</CardDescription></CardHeader>
              <CardContent className="space-y-3">
                {readiness.map((item) => <div key={item.label} className="flex items-center gap-2 text-sm"><CheckCircle2 className={`size-4 ${item.done ? "text-emerald-600" : "text-muted-foreground/40"}`} /><span className={item.done ? "" : "text-muted-foreground"}>{item.label}</span></div>)}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Evaluation pipeline</CardTitle><CardDescription>Stages reported by the Griffin service.</CardDescription></CardHeader>
              <CardContent className="space-y-3">
                {[
                  ["reading", "Read documents"],
                  ["structure", "Extract curriculum structure"],
                  ["connecting", "Identify evidence spans"],
                  ["comparing", "Compare outcomes"],
                  ["preparing", "Prepare alignment report"],
                ].map(([id, label], index) => <div key={id} className="flex items-center gap-3 text-sm text-muted-foreground"><span className="flex size-6 items-center justify-center rounded-full border border-border text-[11px]">{index + 1}</span>{label}</div>)}
              </CardContent>
            </Card>
            <div className="rounded-xl border border-border bg-muted/30 p-4">
              <div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="size-4 text-primary" /> Evidence-first evaluation</div>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">Griffin findings should cite source locations. Absence of a citation is not proof that a student lacks a competency. Final academic decisions remain subject to faculty review.</p>
            </div>
          </aside>
        </div>
      )}

      {activeTab === "overview" && (
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            ["Total evaluations", "—", FolderKanban],
            ["Completed evaluations", "—", CheckCircle2],
            ["Currently processing", "—", LoaderCircle],
          ].map(([label, value, Icon]) => {
            const Glyph = Icon as typeof Activity;
            return <Card key={label as string}><CardContent className="flex items-center gap-3 pt-5"><Glyph className="size-5 text-primary" /><div><p className="text-xs text-muted-foreground">{label as string}</p><p className="text-2xl font-semibold">{value as string}</p></div></CardContent></Card>;
          })}
          <Card className="sm:col-span-3"><CardContent className="py-10 text-center"><Clock3 className="mx-auto mb-3 size-7 text-muted-foreground" /><p className="font-medium">Evaluation history is not connected yet</p><p className="mt-1 text-sm text-muted-foreground">This view will display real Griffin jobs and results when the authenticated task API is available.</p></CardContent></Card>
        </div>
      )}

      {activeTab === "history" && (
        <Card><CardContent className="py-10 text-center"><FolderKanban className="mx-auto mb-3 size-7 text-muted-foreground" /><p className="font-medium">No evaluation history loaded</p><p className="mt-1 text-sm text-muted-foreground">History will be populated from Kairos-backed Griffin evaluation records.</p></CardContent></Card>
      )}
      <Separator />
      <footer className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-2"><BrainCircuit className="size-3.5" /> Griffin model · 2.1.0</span>
        <span>Secure document handling · Kairos authenticated session</span>
      </footer>
    </div>
  );
}
