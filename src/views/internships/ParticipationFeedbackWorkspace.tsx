import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest, ApiError } from "@/api/kairos-client";
import { CalendarDays, MessageSquareText, Send } from "lucide-react";
import { useAuth } from "@/context/auth/AuthContext";

type Participation = { id: number; title: string; starts_on: string; ends_on: string; status: string };
type DailyLog = { id: string; log_date: string; summary: string; tasks_completed: string; status: string };
type Weekly = { id: number; week_number: number; reviewer_type: string; feedback_text?: string | null; status: string };
type Items<T> = { items: T[] };
const fallback = (error: unknown) => error instanceof ApiError ? error.message : "Kairos could not load feedback data.";

export default function ParticipationFeedbackWorkspace() {
  const { account } = useAuth();
  const [participations, setParticipations] = useState<Participation[]>([]);
  const [selected, setSelected] = useState("");
  const [logs, setLogs] = useState<DailyLog[]>([]);
  const [weekly, setWeekly] = useState<Weekly[]>([]);
  const [tab, setTab] = useState("student_self");
  const [dateValue, setDateValue] = useState(new Date().toISOString().slice(0,10));
  const [summary, setSummary] = useState("");
  const [tasks, setTasks] = useState("");
  const [week, setWeek] = useState(1);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const roles = useMemo(() => (account?.roles || []).map((role) => role.toUpperCase()), [account?.roles]);
  const available = [
    ...(roles.includes("STUDENT") ? ["student_self"] : []),
    ...(roles.includes("FACULTY") ? ["faculty_mentor"] : []),
    ...(roles.includes("INDUSTRY_MENTOR") ? ["industry_mentor"] : []),
  ];
  const load = useCallback(async () => {
    setError("");
    try {
      const route = roles.includes("STUDENT") ? "/internships/participations/mine" : "/internships/participations/assigned";
      const response = await apiRequest<Items<Participation>>(route);
      setParticipations(response.items || []);
      setSelected((current)=>current || String(response.items?.[0]?.id || ""));
    } catch(e) { setError(fallback(e)); }
  }, [account?.id, roles]);
  useEffect(()=>{void load();},[load]);
  const loadRecords = useCallback(async()=>{
    if(!selected)return;
    try {
      const [d,w] = await Promise.all([
        apiRequest<Items<DailyLog>>(`/participations/${selected}/daily-logs`),
        apiRequest<Items<Weekly>>(`/participations/${selected}/weekly-feedback`),
      ]);
      setLogs(d.items||[]);setWeekly(w.items||[]);
    } catch(e) { setError(fallback(e)); }
  },[selected]);
  useEffect(()=>{void loadRecords();},[loadRecords]);
  const saveLog=async()=>{
    if(!selected||!summary.trim()||!tasks.trim())return;
    setBusy(true);setError("");
    try{
      await apiRequest(`/participations/${selected}/daily-logs`,{method:"POST",body:JSON.stringify({log_date:dateValue,summary,tasks_completed:tasks})});
      setSummary("");setTasks("");await loadRecords();
    }catch(e){setError(fallback(e));}finally{setBusy(false);}
  };
  const saveWeekly=async()=>{
    if(!selected||!feedback.trim())return;
    setBusy(true);setError("");
    try{
      await apiRequest(`/participations/${selected}/weekly-feedback`,{method:"POST",body:JSON.stringify({week_number:week,reviewer_type:tab,feedback_text:feedback})});
      setFeedback("");await loadRecords();
    }catch(e){setError(fallback(e));}finally{setBusy(false);}
  };
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 text-slate-900 sm:px-6">
    <header><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-700">Internship Feedback</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">Participation feedback workspace</h1><p className="mt-2 text-sm text-slate-600">Daily progress and independent student, faculty and industry feedback records.</p></header>
    {error&&<div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{error}</div>}
    <section className="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl"><label className="text-xs font-semibold text-slate-600">Internship participation<select value={selected} onChange={(e)=>setSelected(e.target.value)} className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm">{participations.map(p=><option value={p.id} key={p.id}>{p.title} · {p.status}</option>)}</select></label><div className="mt-4 grid gap-3 md:grid-cols-2"><div className="rounded-2xl bg-slate-50/80 p-4"><div className="flex items-center gap-2 font-semibold"><CalendarDays className="size-4 text-blue-700"/>Daily log entry</div><div className="mt-3 grid gap-2"><input type="date" value={dateValue} onChange={(e)=>setDateValue(e.target.value)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"/><input value={summary} onChange={(e)=>setSummary(e.target.value)} maxLength={255} placeholder="Progress summary" className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"/><textarea value={tasks} onChange={(e)=>setTasks(e.target.value)} rows={3} placeholder="Tasks completed" className="rounded-xl border border-slate-200 bg-white p-3 text-sm"/><button disabled={busy||!selected} onClick={()=>void saveLog()} className="h-10 rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40">Save daily log</button></div></div><div className="rounded-2xl bg-slate-50/80 p-4"><div className="flex items-center gap-2 font-semibold"><MessageSquareText className="size-4 text-blue-700"/>Weekly feedback</div><div className="mt-3 flex flex-wrap gap-2">{available.map(value=><button key={value} onClick={()=>setTab(value)} className={tab===value?"rounded-full bg-slate-900 px-3 py-2 text-xs font-semibold text-white":"rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700"}>{value==="student_self"?"Student Self":value==="faculty_mentor"?"Faculty Mentor":"Industry Mentor"}</button>)}</div><div className="mt-3 grid gap-2"><label className="text-xs text-slate-600">Week number<input type="number" min={1} value={week} onChange={(e)=>setWeek(Number(e.target.value))} className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"/></label><textarea value={feedback} onChange={(e)=>setFeedback(e.target.value)} rows={3} placeholder="Write this week's feedback…" className="rounded-xl border border-slate-200 bg-white p-3 text-sm"/><button disabled={busy||!available.includes(tab)} onClick={()=>void saveWeekly()} className="flex h-10 items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40"><Send className="size-4"/>Submit feedback</button></div></div></div></section>
    <section className="grid gap-4 lg:grid-cols-2"><div className="rounded-[28px] border border-white/80 bg-white/75 p-5 ring-1 ring-inset ring-white/95 backdrop-blur-xl"><h2 className="font-semibold">Daily log calendar</h2><div className="mt-4 grid grid-cols-7 gap-2">{Array.from({length:35},(_,i)=>{const d=new Date();d.setDate(1-i);const key=d.toISOString().slice(0,10);const match=logs.find(l=>l.log_date===key);return <div key={key} title={match?.summary||key} className={match?"aspect-square rounded-xl bg-blue-100 ring-1 ring-blue-200":"aspect-square rounded-xl bg-slate-50 ring-1 ring-slate-100"}/>;})}</div><div className="mt-4 space-y-2">{logs.map(log=><div key={log.id} className="rounded-xl border border-slate-100 bg-white/80 p-3"><div className="flex justify-between text-xs text-slate-500"><span>{log.log_date}</span><span>{log.status}</span></div><p className="mt-1 text-sm font-medium">{log.summary}</p><p className="mt-1 text-xs text-slate-600">{log.tasks_completed}</p></div>)}</div></div><div className="rounded-[28px] border border-white/80 bg-white/75 p-5 ring-1 ring-inset ring-white/95 backdrop-blur-xl"><h2 className="font-semibold">Three-way feedback history</h2><div className="mt-4 space-y-3">{weekly.map(item=><article key={item.id} className="rounded-2xl border border-slate-100 bg-white/80 p-4"><div className="flex justify-between gap-3"><span className="text-sm font-medium">{item.reviewer_type.replace("_"," ")}</span><span className="text-xs text-slate-500">Week {item.week_number} · {item.status}</span></div>{item.feedback_text&&<p className="mt-2 text-sm text-slate-700">{item.feedback_text}</p>}</article>)}{!weekly.length&&<p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">No feedback submitted for this participation yet.</p>}</div></div></section>
  </main>;
}
