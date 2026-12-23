import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowUp, BookOpen, BrainCircuit, Check, FileText, FolderOpen, ShieldCheck,
  GraduationCap, Layers3, MessageSquarePlus, Paperclip, Plus, Search, Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";

type SessionKind = "curriculum" | "course-review" | "report-analysis";
type Session = { id: string; title: string; kind: SessionKind; updatedAt: string };
type Attachment = { id: string; file: File };

const sessionKinds: Array<{ id: SessionKind; label: string; description: string; icon: typeof BookOpen }> = [
  { id: "curriculum", label: "Curriculum workspace", description: "Design courses, modules and learning outcomes.", icon: BookOpen },
  { id: "course-review", label: "Course & assessment review", description: "Review course material, rubrics and assessments.", icon: Layers3 },
  { id: "report-analysis", label: "Student report analysis", description: "Prepare a scoped report-analysis workspace.", icon: FileText },
];

const suggestions = [
  { title: "Curriculum design", prompt: "Help me structure a course curriculum with measurable learning outcomes." },
  { title: "Review course material", prompt: "Help me review this course material and identify gaps against its learning outcomes." },
  { title: "Analyse an internship report", prompt: "Help me prepare an evidence-led analysis of an internship report against its approved rubric." },
];

const kindLabel = (kind: SessionKind) => sessionKinds.find((item) => item.id === kind)?.label ?? "Griffin session";

export default function GriffinWorkspace() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionKind, setSessionKind] = useState<SessionKind>("curriculum");
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [search, setSearch] = useState("");
  const [institution, setInstitution] = useState("");
  const [programme, setProgramme] = useState("");
  const [course, setCourse] = useState("");
  const [semester, setSemester] = useState("");
  const [notice, setNotice] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? null;
  const filteredSessions = useMemo(
    () => sessions.filter((session) => session.title.toLowerCase().includes(search.toLowerCase())),
    [sessions, search],
  );

  const startSession = (kind: SessionKind = "curriculum") => {
    const id = crypto.randomUUID();
    const session: Session = {
      id,
      title: kindLabel(kind),
      kind,
      updatedAt: "Just now",
    };
    setSessions((current) => [session, ...current]);
    setActiveSessionId(id);
    setSessionKind(kind);
    setPrompt("");
    setAttachments([]);
    setNotice("");
  };

  const changeSessionKind = (kind: SessionKind) => {
    setSessionKind(kind);
    if (activeSessionId) {
      setSessions((current) => current.map((session) => session.id === activeSessionId
        ? { ...session, kind, title: kindLabel(kind) }
        : session));
    }
  };

  const chooseFiles = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.target.files ?? []);
    setAttachments((current) => [
      ...current,
      ...selected.map((file) => ({ id: crypto.randomUUID(), file })),
    ]);
    event.target.value = "";
    setNotice("");
  };

  const removeAttachment = (id: string) => {
    setAttachments((current) => current.filter((item) => item.id !== id));
  };

  const submitPrompt = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!prompt.trim()) return;
    setNotice("The Kairos conversation endpoint is not connected yet. Nothing was sent to Griffin.");
  };

  const selectedKind = sessionKinds.find((item) => item.id === sessionKind)!;
  const KindIcon = selectedKind.icon;

  return (
    <main className="flex min-h-[calc(100vh-9.5rem)] w-full min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-sm xl:flex-row">
      <aside className="flex w-full shrink-0 flex-col border-b border-border bg-muted/20 xl:w-[276px] xl:border-b-0 xl:border-r">
        <div className="flex items-center justify-between gap-3 border-b border-border px-4 py-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><BrainCircuit className="h-5 w-5" /></span>
            <div className="min-w-0"><p className="text-sm font-semibold tracking-tight">Griffin</p><p className="text-[11px] text-muted-foreground">Intelligence workspace</p></div>
          </div>
          <Button size="icon" variant="ghost" aria-label="Start a new session" onClick={() => startSession()}><MessageSquarePlus className="h-4 w-4" /></Button>
        </div>

        <div className="p-3">
          <Button className="w-full justify-start gap-2" onClick={() => startSession()}><Plus className="h-4 w-4" /> New session</Button>
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search sessions" aria-label="Search sessions" className="h-9 w-full rounded-lg border border-border bg-background pl-9 pr-3 text-xs outline-none transition focus:border-primary/50 focus:ring-2 focus:ring-primary/10" />
          </div>
        </div>

        <div className="px-3 pb-2 pt-1">
          <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Recent sessions</p>
          <div className="mt-2 space-y-1">
            {filteredSessions.length ? filteredSessions.map((session) => (
              <button key={session.id} onClick={() => { setActiveSessionId(session.id); setSessionKind(session.kind); setNotice(""); }} className={`group flex w-full items-start gap-2 rounded-lg px-2.5 py-2.5 text-left transition ${activeSessionId === session.id ? "bg-primary/8 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                <MessageSquarePlus className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{session.title}</span><span className="mt-0.5 block text-[10px] text-muted-foreground">{session.updatedAt}</span></span>
              </button>
            )) : <p className="px-2.5 py-4 text-xs leading-5 text-muted-foreground">{sessions.length ? "No sessions match your search." : "Your conversations will appear here when sessions are connected to Kairos."}</p>}
          </div>
        </div>

        <div className="mt-auto border-t border-border p-3">
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /><span className="text-[11px] font-medium">Connection not configured</span></div>
            <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">This workspace is being prepared. No live inference is being presented.</p>
          </div>
        </div>
      </aside>

      <section className="flex min-h-[650px] min-w-0 flex-1 flex-col">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5 sm:px-7">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-[11px] text-muted-foreground"><span>Kairos</span><span>/</span><span>Griffin</span>{activeSession && <><span>/</span><span className="truncate text-foreground">{activeSession.title}</span></>}</div>
            <h1 className="mt-1 text-lg font-semibold tracking-tight">{activeSession ? activeSession.title : "Your academic intelligence workspace"}</h1>
          </div>
          <Badge variant="outline" className="gap-1.5 rounded-full border-amber-500/25 bg-amber-500/5 px-2.5 py-1 text-[10px] font-medium text-amber-700 dark:text-amber-400"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /> Not connected</Badge>
        </header>

        <div className="border-b border-border bg-muted/10 px-5 py-3 sm:px-7">
          <div className="mb-2 flex items-center gap-2"><GraduationCap className="h-3.5 w-3.5 text-muted-foreground" /><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Academic context</span><span className="text-[10px] text-muted-foreground">· Optional until a task requires it</span></div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <label className="min-w-0"><span className="sr-only">Institution</span><select value={institution} onChange={(event) => setInstitution(event.target.value)} className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground outline-none focus:border-primary/50"><option value="">Select institution</option><option value="Current institution">Current institution</option></select></label>
            <label className="min-w-0"><span className="sr-only">Programme</span><select value={programme} onChange={(event) => setProgramme(event.target.value)} className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground outline-none focus:border-primary/50"><option value="">Select programme</option><option value="Programme context">Programme context</option></select></label>
            <label className="min-w-0"><span className="sr-only">Course</span><select value={course} onChange={(event) => setCourse(event.target.value)} className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground outline-none focus:border-primary/50"><option value="">Select course</option><option value="Course context">Course context</option></select></label>
            <label className="min-w-0"><span className="sr-only">Semester</span><select value={semester} onChange={(event) => setSemester(event.target.value)} className="h-9 w-full rounded-lg border border-border bg-background px-2.5 text-xs text-muted-foreground outline-none focus:border-primary/50"><option value="">Select semester</option>{Array.from({ length: 8 }, (_, index) => <option key={index + 1} value={`Semester ${index + 1}`}>Semester {index + 1}</option>)}</select></label>
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-5 py-12 sm:px-8">
          <div className="w-full max-w-3xl">
            <div className="mx-auto mb-8 max-w-xl text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-primary/15 bg-primary/5 text-primary"><Sparkles className="h-6 w-6" /></div>
              <p className="mt-5 text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">Kairos intelligence</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">{activeSession ? "Your workspace is ready" : "Where would you like to begin?"}</h2>
              <p className="mx-auto mt-3 max-w-lg text-sm leading-6 text-muted-foreground">{activeSession ? `This ${selectedKind.label.toLowerCase()} session is ready for its first instruction. Confirm the academic context above before working with student-specific material.` : "Create a focused workspace for academic planning, course review or student report analysis. Your context stays explicit."}</p>
            </div>

            {!activeSession && <div className="grid gap-3 md:grid-cols-3">
              {suggestions.map((item, index) => {
                const Icon = sessionKinds[index].icon;
                return <button key={item.title} onClick={() => { startSession(sessionKinds[index].id); setPrompt(item.prompt); }} className="group rounded-xl border border-border bg-background p-4 text-left transition hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-md">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted text-foreground transition group-hover:bg-primary/10 group-hover:text-primary"><Icon className="h-4 w-4" /></span>
                  <span className="mt-4 block text-sm font-semibold">{item.title}</span>
                  <span className="mt-1.5 block text-xs leading-5 text-muted-foreground">{sessionKinds[index].description}</span>
                </button>;
              })}
            </div>}

            <Card className="mt-6 border-border/90 p-3 shadow-none sm:p-4">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-2"><KindIcon className="h-4 w-4 text-primary" /><span className="text-xs font-semibold">{selectedKind.label}</span></div>
                <select aria-label="Workspace type" value={sessionKind} onChange={(event) => changeSessionKind(event.target.value as SessionKind)} className="h-8 rounded-md border border-border bg-background px-2 text-[11px] text-muted-foreground outline-none focus:border-primary/50">
                  {sessionKinds.map((kind) => <option key={kind.id} value={kind.id}>{kind.label}</option>)}
                </select>
              </div>
              <form onSubmit={submitPrompt}>
                <textarea value={prompt} onChange={(event) => { setPrompt(event.target.value); setNotice(""); }} rows={3} placeholder="Describe what you want to work on…" className="min-h-24 w-full resize-y border-0 bg-transparent px-1 py-2 text-sm leading-6 outline-none placeholder:text-muted-foreground/70" />
                {attachments.length > 0 && <div className="flex flex-wrap gap-2 border-t border-border px-1 py-3">{attachments.map(({ id, file }) => <span key={id} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px]"><FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="max-w-40 truncate">{file.name}</span><button type="button" onClick={() => removeAttachment(id)} aria-label={`Remove ${file.name}`}><X className="h-3 w-3" /></button></span>)}</div>}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
                  <div className="flex items-center gap-1">
                    <input ref={fileInput} type="file" multiple className="hidden" onChange={chooseFiles} />
                    <Button type="button" size="sm" variant="ghost" className="h-8 gap-2 px-2 text-xs text-muted-foreground" onClick={() => fileInput.current?.click()}><Paperclip className="h-3.5 w-3.5" /> Attach files</Button>
                    <span className="hidden text-[10px] text-muted-foreground sm:inline">File processing will be handled by Kairos.</span>
                  </div>
                  <Button type="submit" size="sm" className="h-9 gap-2 px-4" disabled={!prompt.trim()}><span>Send</span><ArrowUp className="h-3.5 w-3.5" /></Button>
                </div>
              </form>
              {notice && <p role="status" className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-amber-800 dark:text-amber-300">{notice}</p>}
            </Card>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5"><Check className="h-3 w-3" /> Kairos-controlled context</span>
              <span className="inline-flex items-center gap-1.5"><FolderOpen className="h-3 w-3" /> Document-aware workflow planned</span>
              <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3 w-3" /> Permission-aware by design</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

