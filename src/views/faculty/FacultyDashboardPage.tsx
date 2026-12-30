import { useCallback, useEffect, useState, type ComponentType } from "react";
import { Link } from "react-router";
import { Activity, AlertTriangle, ArrowUpRight, RefreshCw, Search, Users } from "lucide-react";
import type { LucideProps } from "lucide-react";
import { apiRequest, ApiError } from "@/api/kairos-client";

type M = { id:number; student_number:string; name:string; department?:string; programme?:string; industry_mentor_name?:string; log_completion_rate:number; pending_weekly_feedback_count:number };
type D = { faculty:{name:string;department?:string}; kpis:{active_mentees:number;active_internships:number;pending_weekly_reviews:number;reports_ready_for_review:number;latest_griffin_average:number|null}; mentees:M[]; needs_faculty_action:Array<{student_id:number;student_name:string;count:number}> };
type MetricIcon = ComponentType<LucideProps>;
const metrics: Array<{label:string;value:(k:D["kpis"])=>number;icon:MetricIcon}> = [
 {label:"Assigned Mentees",value:k=>k.active_mentees,icon:Users},
 {label:"Active Internships",value:k=>k.active_internships,icon:Activity},
 {label:"Pending Weekly Reviews",value:k=>k.pending_weekly_reviews,icon:AlertTriangle},
 {label:"Evaluated Reports",value:k=>k.reports_ready_for_review,icon:ArrowUpRight},
];

export default function FacultyDashboardPage() {
 const [data,setData]=useState<D|null>(null);
 const [error,setError]=useState("");
 const [query,setQuery]=useState("");
 const [busy,setBusy]=useState(false);
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try { setData(await apiRequest<D>("/faculty/dashboard")); }
  catch (cause) { setError(cause instanceof ApiError?cause.message:"Unable to load faculty dashboard."); }
  finally { setBusy(false); }
 },[]);
 useEffect(()=>{void load();},[load]);
 const rows=data?.mentees.filter(item=>(item.name+" "+item.student_number).toLowerCase().includes(query.toLowerCase()))??[];
 const card="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-[0_12px_32px_rgba(15,23,42,.07)] ring-1 ring-inset ring-white/95 backdrop-blur-xl [corner-shape:squircle]";
 return <main className="min-h-screen bg-white/65 p-6 text-slate-900 backdrop-blur-2xl">
  <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
   <div><p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Faculty / Supervision Overview</p><h1 className="mt-2 whitespace-nowrap text-3xl font-semibold">Faculty Mentorship Overview</h1><p className="mt-2 text-sm text-slate-600">{data?.faculty.department||"Faculty supervision"} · {data?.faculty.name||""}</p></div>
   <button type="button" onClick={()=>void load()} disabled={busy} className="flex h-10 items-center gap-2 rounded-xl border border-white bg-white/80 px-4 text-sm font-semibold disabled:opacity-60"><RefreshCw className="size-4"/>Refresh</button>
  </header>
  {error&&<div role="alert" className="mb-4 flex items-center justify-between rounded-xl bg-rose-50 p-3 text-sm text-rose-700"><span>{error}</span><button type="button" onClick={()=>void load()} className="font-semibold underline">Retry</button></div>}
  <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
   {metrics.map(metric=>{const Icon=metric.icon;const value=data?metric.value(data.kpis):0;return <section key={metric.label} className={card}><div className="flex justify-between text-sm text-slate-600"><span>{metric.label}</span><Icon aria-hidden="true" className="size-5 text-blue-700"/></div><p className="mt-4 text-3xl font-semibold">{busy?"…":String(value)}</p>{metric.label==="Evaluated Reports"&&<p className="mt-2 text-xs text-slate-500">Griffin average: {data?.kpis.latest_griffin_average??"Not available"}</p>}{metric.label==="Pending Weekly Reviews"&&value>0&&<span className="mt-2 inline-block rounded-full bg-amber-100 px-2 py-1 text-xs text-amber-800">Action required</span>}</section>;})}
  </div>
  <div className="mt-5 grid gap-5 xl:grid-cols-[1.6fr_.8fr]">
   <section className={card}><div className="flex flex-wrap justify-between gap-3"><div><h2 className="text-lg font-semibold">Assigned mentees</h2><p className="text-sm text-slate-500">Active supervision roster</p></div><label className="relative"><span className="sr-only">Search mentees</span><Search aria-hidden="true" className="absolute left-3 top-3 size-4 text-slate-400"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search mentees" className="h-10 rounded-xl border bg-white pl-9 pr-3 text-sm"/></label></div>
    <div className="mt-4 space-y-3">{rows.map(mentee=><article key={mentee.id} className="rounded-2xl border border-slate-100 bg-white/80 p-4"><div className="flex flex-wrap justify-between gap-3"><div><p className="font-semibold">{mentee.name} <span className="text-xs font-normal text-slate-500">#{mentee.student_number}</span></p><p className="mt-1 text-xs text-slate-500">{mentee.department||"Department unavailable"} · {mentee.programme||"Programme unavailable"} · {mentee.industry_mentor_name||"Industry mentor not assigned"}</p></div><Link to={`/faculty/mentees/${mentee.id}`} className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white">Supervise & Review ↗</Link></div><div className="mt-3 flex items-center gap-3"><div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-blue-600" style={{width:`${Math.max(0,Math.min(100,mentee.log_completion_rate))}%`}}/></div><span className="text-xs text-slate-500">{mentee.log_completion_rate}% logs</span><span className="text-xs text-amber-700">{mentee.pending_weekly_feedback_count} pending</span></div></article>)}
    {!rows.length&&<p className="rounded-2xl border border-dashed p-8 text-center text-sm text-slate-500">{busy?"Loading mentees…":query?"No mentees match this search.":"No active mentees found."}</p>}</div>
   </section>
   <section className={card}><h2 className="text-lg font-semibold">Needs faculty action</h2><div className="mt-4 space-y-2">{data?.needs_faculty_action.map(action=><Link key={action.student_id} to={`/faculty/mentees/${action.student_id}`} className="block rounded-xl bg-slate-50 p-3 text-sm"><b>{action.student_name}</b><p className="text-xs text-slate-500">{action.count} weekly review(s) pending</p></Link>)}{data&&!data.needs_faculty_action.length&&<p className="text-sm text-slate-500">All caught up.</p>}</div><Link to="/faculty/mentorship" className="mt-4 inline-block text-sm font-semibold text-blue-700">Mentorship administration</Link></section>
  </div>
 </main>;
}
