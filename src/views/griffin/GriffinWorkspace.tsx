import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import {
  ArrowUp, BookOpen, BrainCircuit, Check, ChevronDown, FileText, FolderOpen,
  GraduationCap, Layers3, MessageSquare, MessageSquarePlus, Paperclip, Plus,
  Search, ShieldCheck, Sparkles, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
  InputGroupInput,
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
import Aurora from "@/components/Aurora";
import { griffinApi, type GriffinChatMessage } from "@/api/griffin";

type SessionKind = "curriculum" | "course-review" | "report-analysis";
type Session = { id: string; title: string; kind: SessionKind; updatedAt: string };
type Attachment = { id: string; file: File };

const sessionKinds: Array<{ id: SessionKind; label: string; description: string; icon: typeof BookOpen }> = [
  { id: "curriculum", label: "Curriculum workspace", description: "Design courses, modules and learning outcomes.", icon: BookOpen },
  { id: "course-review", label: "Course & assessment review", description: "Review course material, rubrics and assessments.", icon: Layers3 },
  { id: "report-analysis", label: "Student report analysis", description: "Prepare a scoped report-analysis workspace.", icon: FileText },
];

const suggestions = [
  { title: "Build a curriculum", prompt: "Help me structure a course curriculum with measurable learning outcomes.", icon: BookOpen },
  { title: "Review course material", prompt: "Help me review this course material and identify gaps against its learning outcomes.", icon: Layers3 },
  { title: "Analyse a report", prompt: "Help me prepare an evidence-led analysis of an internship report against its approved rubric.", icon: FileText },
];

const kindLabel = (kind: SessionKind) => sessionKinds.find((item) => item.id === kind)?.label ?? "Griffin session";
const contextScopes = ["Institution", "Programme", "Course", "Semester"];

export default function GriffinWorkspace() {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sessionKind, setSessionKind] = useState<SessionKind>("curriculum");
  const [prompt, setPrompt] = useState("");
  const [attachments, setAttachments] = useState<Attachment[]>([]);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [messages, setMessages] = useState<GriffinChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [connection, setConnection] = useState<"checking" | "connected" | "unavailable">("checking");
  const [contextOpen, setContextOpen] = useState(true);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    griffinApi.status().then(() => { if (active) setConnection("connected"); })
      .catch(() => { if (active) setConnection("unavailable"); });
    return () => { active = false; };
  }, []);

  const activeSession = sessions.find((session) => session.id === activeSessionId) ?? null;
  const filteredSessions = useMemo(
    () => sessions.filter((session) => session.title.toLowerCase().includes(search.toLowerCase())),
    [sessions, search],
  );

  const startSession = (kind: SessionKind = "curriculum") => {
    const id = crypto.randomUUID();
    const session: Session = { id, title: kindLabel(kind), kind, updatedAt: "Just now" };
    setSessions((current) => [session, ...current]);
    setActiveSessionId(id);
    setSessionKind(kind);
    setPrompt("");
    setAttachments([]);
    setMessages([]);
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

  const removeAttachment = (id: string) => setAttachments((current) => current.filter((item) => item.id !== id));

  const submitPrompt = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const content = prompt.trim();
    if (!content || sending) return;
    if (attachments.length) {
      setNotice("File upload is not supported by the current Griffin chat API. Remove attachments before sending your message.");
      return;
    }
    const nextMessages: GriffinChatMessage[] = [...messages, { role: "user", content }];
    setMessages(nextMessages);
    setPrompt("");
    setNotice("");
    setSending(true);
    try {
      const response = await griffinApi.chat({ messages: nextMessages, temperature: 0.2, max_tokens: 1024 });
      const answer = response.choices?.[0]?.message;
      if (!answer?.content) throw new Error("Griffin returned an empty response.");
      setMessages([...nextMessages, answer]);
      setConnection("connected");
    } catch (error) {
      setMessages(messages);
      setPrompt(content);
      setConnection("unavailable");
      setNotice(error instanceof Error ? error.message : "Unable to reach Griffin. Your message was not delivered.");
    } finally {
      setSending(false);
    }
  };

  const selectedKind = sessionKinds.find((item) => item.id === sessionKind)!;
  const KindIcon = selectedKind.icon;

  return (
    <main className="flex min-h-[calc(100vh-9.5rem)] w-full min-w-0 overflow-hidden rounded-2xl border border-border bg-background shadow-sm">
      <aside className="hidden w-[268px] shrink-0 flex-col border-r border-border bg-muted/[0.16] lg:flex">
        <div className="flex h-[68px] items-center justify-between border-b border-border px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground"><BrainCircuit className="size-[18px]" /></span>
            <div className="min-w-0"><p className="text-sm font-semibold tracking-tight">Griffin</p><p className="text-[11px] text-muted-foreground">Academic intelligence</p></div>
          </div>
          <Button size="icon" variant="ghost" className="size-8" aria-label="Start a new session" onClick={() => startSession()}><MessageSquarePlus className="size-4" /></Button>
        </div>

        <div className="p-3">
          <Button className="h-9 w-full justify-start gap-2 rounded-lg text-xs" onClick={() => startSession()}><Plus className="size-4" /> New conversation</Button>
          <InputGroup className="mt-3 h-9 border-border/80 bg-background">
            <InputGroupAddon><Search className="size-3.5" /></InputGroupAddon>
            <InputGroupInput value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search conversations" aria-label="Search conversations" className="h-full min-w-0 text-xs" />
          </InputGroup>
        </div>

        <div className="px-3 pb-2 pt-2">
          <p className="px-2 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">Recent</p>
          <ScrollArea className="mt-2 max-h-[calc(100vh-22rem)]">
            <div className="space-y-1 pr-2">
              {filteredSessions.length ? filteredSessions.map((session) => (
                <button key={session.id} onClick={() => { setActiveSessionId(session.id); setSessionKind(session.kind); setNotice(""); }} className={`group flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2.5 text-left transition-colors ${activeSessionId === session.id ? "bg-primary/10 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}>
                  <MessageSquare className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block truncate text-xs font-medium">{session.title}</span><span className="mt-1 block text-[10px] text-muted-foreground">{session.updatedAt}</span></span>
                </button>
              )) : <p className="px-2.5 py-4 text-xs leading-5 text-muted-foreground">{sessions.length ? "No conversations match your search." : "Your recent conversations will appear here."}</p>}
            </div>
          </ScrollArea>
        </div>

        <div className="mt-auto border-t border-border p-3">
          <div className="rounded-xl border border-border/80 bg-background px-3 py-2.5">
            <div className="flex items-center gap-2"><span className={`size-1.5 rounded-full ${connection === "connected" ? "bg-emerald-500" : "bg-amber-500"}`} /><span className="text-[11px] font-medium">{connection === "connected" ? "Griffin connected" : connection === "checking" ? "Checking Griffin…" : "Griffin unavailable"}</span></div>
            <p className="mt-1 text-[10px] leading-4 text-muted-foreground">Live inference {connection === "connected" ? "is reachable." : "connection is being checked."}</p>
          </div>
        </div>
      </aside>

      <section className="flex min-h-[680px] min-w-0 flex-1 flex-col">
        <header className="flex min-h-[68px] flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-3 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/8 text-primary lg:hidden"><BrainCircuit className="size-[18px]" /></div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] text-muted-foreground"><span>Kairos</span><span>/</span><span>Griffin</span>{activeSession && <><span>/</span><span className="truncate text-foreground">{activeSession.title}</span></>}</div>
              <h1 className="mt-0.5 truncate text-sm font-semibold tracking-tight sm:text-[15px]">{activeSession ? activeSession.title : "New conversation"}</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className={`gap-1.5 rounded-full px-2.5 py-1 text-[10px] font-medium ${connection === "connected" ? "border-emerald-500/25 bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-400" : "border-amber-500/25 bg-amber-500/[0.06] text-amber-700 dark:text-amber-400"}`}><span className={`size-1.5 rounded-full ${connection === "connected" ? "bg-emerald-500" : "bg-amber-500"}`} />{connection === "connected" ? "Connected" : connection === "checking" ? "Connecting…" : "Not connected"}</Badge>
          </div>
        </header>

        <div className="border-b border-border/80 bg-muted/[0.12] px-4 py-2.5 sm:px-7">
          <button type="button" onClick={() => setContextOpen((open) => !open)} className="flex w-full items-center justify-between gap-3 text-left">
            <span className="flex items-center gap-2"><GraduationCap className="size-3.5 text-muted-foreground" /><span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Academic context</span><span className="hidden text-[10px] text-muted-foreground sm:inline">Not selected</span></span>
            <ChevronDown className={`size-3.5 text-muted-foreground transition-transform ${contextOpen ? "rotate-180" : ""}`} />
          </button>
          {contextOpen && <div className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            {contextScopes.map((label) => (
              <Select key={label} disabled value="">
                <SelectTrigger size="sm" className="h-8 w-full border-border/80 bg-background text-[11px]"><SelectValue placeholder={`Select ${label.toLowerCase()}`} /></SelectTrigger>
                <SelectContent><SelectItem value="unavailable">Unavailable until context API is connected</SelectItem></SelectContent>
              </Select>
            ))}
          </div>}
        </div>

        <ScrollArea className="min-h-0 flex-1">
          {messages.length > 0 ? <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 px-5 py-8 sm:px-10">{messages.map((message, index) => <div key={`${index}-${message.role}`} className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-6 ${message.role === "user" ? "ml-auto bg-primary text-primary-foreground" : "mr-auto border border-border bg-card text-foreground"}`}><p className="mb-1 text-[10px] font-semibold uppercase tracking-wide opacity-65">{message.role === "user" ? "You" : "Griffin"}</p><p className="whitespace-pre-wrap">{message.content}</p></div>)}{sending && <div className="mr-auto rounded-xl border border-border bg-card px-4 py-3 text-xs text-muted-foreground">Griffin is thinking…</div>}</div> : <div className="relative isolate mx-auto flex min-h-[480px] w-full max-w-5xl flex-col justify-center overflow-hidden px-5 py-12 sm:px-10">
            <div className="pointer-events-none absolute inset-x-0 top-0 z-0 h-[340px] opacity-75" aria-hidden="true">
              <Aurora
                colorStops={["#7C6CFF", "#63C8E8", "#B6A0FF"]}
                amplitude={0.85}
                blend={0.72}
                height={0.48}
                speed={0.32}
                scale={0.82}
                glow={0.42}
                brightness={0.82}
                layers={2}
                mouseInteraction
                intro
                opacity={0.72}
                lightMode
              />
            </div>
            <div className="relative z-10 mx-auto w-full max-w-3xl">
            <Empty className="gap-4 border-0 p-0">
              <EmptyHeader className="max-w-xl gap-2">
                <EmptyMedia variant="icon" className="mb-1 size-12 rounded-2xl border border-primary/15 bg-primary/[0.06] text-primary [&_svg]:size-5"><Sparkles /></EmptyMedia>
                <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-primary">Griffin intelligence</p>
                <EmptyTitle className="text-center text-2xl font-semibold tracking-[-0.04em] sm:text-[32px]">{activeSession ? "What shall we work on?" : "How can I help today?"}</EmptyTitle>
                <EmptyDescription className="max-w-md text-center text-[13px] leading-6">{activeSession ? `Your ${selectedKind.label.toLowerCase()} is ready. Add the relevant academic context before working with institution or student-specific material.` : "A focused space for curriculum design, course review and evidence-led academic analysis."}</EmptyDescription>
              </EmptyHeader>
            </Empty>

            <div className="mt-8 grid gap-2.5 sm:grid-cols-3">
              {suggestions.map((item) => {
                const Icon = item.icon;
                return <button key={item.title} type="button" onClick={() => { if (!activeSession) startSession(item.title === "Build a curriculum" ? "curriculum" : item.title === "Review course material" ? "course-review" : "report-analysis"); setPrompt(item.prompt); setNotice(""); }} className="group rounded-xl border border-border/80 bg-card p-3.5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/35 hover:shadow-sm">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-primary/10 group-hover:text-primary"><Icon className="size-4" /></span>
                  <span className="mt-3 block text-xs font-semibold">{item.title}</span>
                  <span className="mt-1 block text-[11px] leading-[1.55] text-muted-foreground">{item.title === "Build a curriculum" ? "Map modules and learning outcomes." : item.title === "Review course material" ? "Find gaps and alignment issues." : "Review evidence against a rubric."}</span>
                </button>;
              })}
            </div>
            </div>
          </div>}
        </ScrollArea>

        <div className="border-t border-border bg-background px-4 pb-4 pt-3 sm:px-7 sm:pb-5">
          <div className="mx-auto w-full max-w-3xl">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <Select value={sessionKind} onValueChange={(value) => changeSessionKind(value as SessionKind)}>
                <SelectTrigger size="sm" aria-label="Workspace type" className="h-7 w-auto gap-2 border-0 bg-transparent px-1.5 text-[10px] font-medium text-muted-foreground shadow-none hover:bg-muted"><KindIcon className="size-3.5 text-primary" /><SelectValue /></SelectTrigger>
                <SelectContent>{sessionKinds.map((kind) => <SelectItem key={kind.id} value={kind.id}>{kind.label}</SelectItem>)}</SelectContent>
              </Select>
              <span className="text-[10px] text-muted-foreground">Kairos context controls this workspace</span>
            </div>
            <form onSubmit={submitPrompt}>
              <InputGroup className="h-auto min-h-[116px] flex-col items-stretch rounded-2xl border-border bg-card px-3 pt-2 shadow-[0_3px_16px_-12px_rgba(0,0,0,0.22)] focus-within:border-primary/35 focus-within:ring-2 focus-within:ring-primary/10">
                <InputGroupTextarea value={prompt} onChange={(event) => { setPrompt(event.target.value); setNotice(""); }} rows={3} placeholder="Message Griffin…" aria-label="Message Griffin" className="min-h-[66px] w-full resize-none border-0 px-1 py-2 text-[13px] leading-6 shadow-none focus-visible:ring-0" />
                {attachments.length > 0 && <div className="flex flex-wrap gap-2 border-t border-border/70 px-1 py-2">{attachments.map(({ id, file }) => <span key={id} className="inline-flex max-w-full items-center gap-2 rounded-lg border border-border bg-muted/40 px-2.5 py-1.5 text-[10px]"><FileText className="size-3.5 shrink-0 text-muted-foreground" /><span className="max-w-40 truncate">{file.name}</span><button type="button" onClick={() => removeAttachment(id)} aria-label={`Remove ${file.name}`}><X className="size-3" /></button></span>)}</div>}
                <InputGroupAddon align="block-end" className="border-t border-border/70 px-0 pb-1 pt-2">
                  <input ref={fileInput} type="file" multiple className="hidden" onChange={chooseFiles} />
                  <InputGroupButton type="button" size="icon-sm" variant="outline" className="size-8 rounded-lg" aria-label="Attach files" onClick={() => fileInput.current?.click()}><Paperclip className="size-4" /></InputGroupButton>
                  <span className="ml-2 hidden text-[10px] text-muted-foreground sm:inline">Text chat connected · file upload unavailable</span>
                  <InputGroupButton type="submit" size="icon-sm" variant="default" disabled={!prompt.trim() || sending || connection !== "connected"} className="ml-auto size-8 rounded-lg" aria-label="Send message"><ArrowUp className="size-4" /></InputGroupButton>
                </InputGroupAddon>
              </InputGroup>
            </form>
            {notice && <p role="status" className="mt-2 rounded-lg border border-amber-500/20 bg-amber-500/[0.05] px-3 py-2 text-[11px] leading-5 text-amber-800 dark:text-amber-300">{notice}</p>}
            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-[9px] text-muted-foreground">
              <span className="inline-flex items-center gap-1"><Check className="size-3" /> Kairos-managed context</span>
              <span className="inline-flex items-center gap-1"><FolderOpen className="size-3" /> Source-aware workflow</span>
              <span className="inline-flex items-center gap-1"><ShieldCheck className="size-3" /> Permission-aware</span>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
