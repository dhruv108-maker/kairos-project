import { useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowUp, BookOpen, BrainCircuit, Check, FileText, FolderOpen, ShieldCheck,
  GraduationCap, Layers3, MessageSquarePlus, Paperclip, Plus, Search, Sparkles,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupTextarea,
} from "@/components/ui/input-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";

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
            <InputGroup className="h-9 bg-background">
              <InputGroupAddon><Search className="h-3.5 w-3.5" /></InputGroupAddon>
              <input data-slot="input-group-control" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search sessions" aria-label="Search sessions" className="h-full min-w-0 flex-1 bg-transparent pr-2 text-xs outline-none placeholder:text-muted-foreground" />
            </InputGroup>
          </div>
        </div>

        <div className="px-3 pb-2 pt-1">
          <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Recent sessions</p>
          <ScrollArea className="mt-2 max-h-[38vh] xl:max-h-[calc(100vh-21rem)]">
          <div className="space-y-1 pr-2">
            {filteredSessions.length ? filteredSessions.map((session) => (
              <button key={session.id} onClick={() => { setActiveSessionId(session.id); setSessionKind(session.kind); setNotice(""); }} className={`group flex w-full items-start gap-2 rounded-lg px-2.5 py-2.5 text-left transition ${activeSessionId === session.id ? "bg-primary/8 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                <MessageSquarePlus className="mt-0.5 h-4 w-4 shrink-0" />
                <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{session.title}</span><span className="mt-0.5 block text-[10px] text-muted-foreground">{session.updatedAt}</span></span>
              </button>
            )) : <p className="px-2.5 py-4 text-xs leading-5 text-muted-foreground">{sessions.length ? "No sessions match your search." : "Your conversations will appear here when sessions are connected to Kairos."}</p>}
          </div>
          </ScrollArea>
        </div>

        <div className="mt-auto border-t border-border p-3">
          <div className="rounded-xl border border-border bg-background p-3">
            <div className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-amber-500" /><span className="text-[11px] font-medium">Connection not configured</span></div>
            <p className="mt-1.5 text-[10px] leading-4 text-muted-foreground">Session persistence and live inference are not connected yet.</p>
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
          <div className="mb-2 flex items-center gap-2"><GraduationCap className="h-3.5 w-3.5 text-muted-foreground" /><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Academic context</span><span className="text-[10px] text-muted-foreground">· Context catalogue connection pending</span></div>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Institution", institution, setInstitution],
              ["Programme", programme, setProgramme],
              ["Course", course, setCourse],
              ["Semester", semester, setSemester],
            ].map(([label, value]) => (
              <Select key={String(label)} disabled value={String(value)} onValueChange={() => undefined}>
                <SelectTrigger size="sm" className="w-full bg-muted/40 text-xs"><SelectValue placeholder={`Select ${String(label).toLowerCase()}`} /></SelectTrigger>
                <SelectContent><SelectItem value="unavailable">Unavailable until context API is connected</SelectItem></SelectContent>
              </Select>
            ))}
          </div>
        </div>

        <div className="flex flex-1 flex-col items-center justify-center px-5 py-12 sm:px-8">
          <div className="w-full max-w-3xl">
            <Empty className="mb-7 gap-3 border-0 p-0">
              <EmptyHeader className="max-w-xl gap-2">
                <EmptyMedia variant="icon" className="mb-1 size-14 rounded-2xl border border-primary/15 bg-primary/5 text-primary [&_svg]:size-6">
                  <Sparkles />
                </EmptyMedia>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">Kairos intelligence</p>
                <EmptyTitle className="text-3xl font-semibold tracking-[-0.04em] sm:text-4xl">{activeSession ? "Your workspace is ready" : "Where would you like to begin?"}</EmptyTitle>
                <EmptyDescription className="max-w-lg text-sm leading-6">{activeSession ? `This ${selectedKind.label.toLowerCase()} session is ready for its first instruction. Confirm the academic context above before working with student-specific material.` : "Create a focused workspace for academic planning, course review or student report analysis. Your context stays explicit."}</EmptyDescription>
              </EmptyHeader>
            </Empty>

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
                <Select value={sessionKind} onValueChange={(value) => changeSessionKind(value as SessionKind)}>
                  <SelectTrigger size="sm" aria-label="Workspace type" className="w-auto min-w-48 bg-background text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {sessionKinds.map((kind) => <SelectItem key={kind.id} value={kind.id}>{kind.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <form onSubmit={submitPrompt}>
                <InputGroup className="h-auto min-h-32 flex-col items-stretch rounded-xl border-border bg-background px-3 pt-2 shadow-none focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/10">
                  <InputGroupTextarea value={prompt} onChange={(event) => { setPrompt(event.target.value); setNotice(""); }} rows={3} placeholder="Describe what you want to work on…" aria-label="Message Griffin" className="min-h-20 w-full px-1 text-sm leading-6" />
                  {attachments.length > 0 && <div className="flex flex-wrap gap-2 border-t border-border px-1 py-3">{attachments.map(({ id, file }) => <span key={id} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[11px]"><FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="max-w-40 truncate">{file.name}</span><button type="button" onClick={() => removeAttachment(id)} aria-label={`Remove ${file.name}`}><X className="h-3 w-3" /></button></span>)}</div>}
                  <InputGroupAddon align="block-end" className="border-t border-border px-0 pt-2">
                    <input ref={fileInput} type="file" multiple className="hidden" onChange={chooseFiles} />
                    <InputGroupButton type="button" size="icon-sm" variant="outline" aria-label="Attach files" onClick={() => fileInput.current?.click()}><Paperclip className="h-4 w-4" /></InputGroupButton>
                    <span className="ml-1 hidden text-[10px] text-muted-foreground sm:inline">Local file preview · upload not connected</span>
                    <InputGroupButton type="submit" size="icon-sm" variant="default" disabled={!prompt.trim()} className="ml-auto" aria-label="Send message"><ArrowUp className="h-4 w-4" /></InputGroupButton>
                  </InputGroupAddon>
                </InputGroup>
              </form>
              {notice && <p role="status" className="mt-3 rounded-lg border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs leading-5 text-amber-800 dark:text-amber-300">{notice}</p>}
            </Card>

            <Separator className="mt-5" />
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

