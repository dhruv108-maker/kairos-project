import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { Link } from "react-router";
import { Activity, AlertTriangle, ArrowUpRight, RefreshCw, Search, Users } from "lucide-react";
import type { LucideProps } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest, ApiError } from "@/api/kairos-client";

type M = { id:number; student_number:string; name:string; department?:string; programme?:string; industry_mentor_name?:string; log_completion_rate:number; pending_weekly_feedback_count:number };
type D = { faculty:{name:string;department?:string}; kpis:{active_mentees:number;active_internships:number;pending_weekly_reviews:number;reports_ready_for_review:number;latest_griffin_average:number|null}; mentees:M[]; needs_faculty_action:Array<{student_id:number;student_name:string;count:number}> };
type MetricIcon = ComponentType<LucideProps>;
const metrics: Array<{label:string;value:(k:D["kpis"])=>number;icon:MetricIcon}> = [
 {label:"Assigned Active Mentees",value:k=>k.active_mentees,icon:Users},
 {label:"Mentees in Active Placements",value:k=>k.active_internships,icon:Activity},
 {label:"Pending Weekly Faculty Reviews",value:k=>k.pending_weekly_reviews,icon:AlertTriangle},
 {label:"Reports Ready for Review",value:k=>k.reports_ready_for_review,icon:ArrowUpRight},
];
const card="rounded-[24px] border border-white/75 bg-white/55 p-5 shadow-[0_8px_30px_rgba(15,23,42,0.05),inset_0_1px_0_0_rgba(255,255,255,0.9)] backdrop-blur-2xl backdrop-saturate-150 [corner-shape:squircle]";

export default function FacultyDashboardPage() {
 const [data,setData]=useState<D|null>(null);
 const [error,setError]=useState("");
 const [query,setQuery]=useState("");
 const [busy,setBusy]=useState(false);
 const [preview,setPreview]=useState(false);
 const load=useCallback(async()=>{
  setBusy(true);setError("");
  try { setData(await apiRequest<D>("/faculty/dashboard")); }
  catch (cause) { setError(cause instanceof ApiError?cause.message:"Unable to load faculty dashboard."); }
  finally { setBusy(false); }
 },[]);
 useEffect(()=>{void load();},[load]);
 const rows=useMemo(()=>data?.mentees.filter(item=>(item.name+" "+item.student_number).toLowerCase().includes(query.toLowerCase()))??[],[data?.mentees,query]);
 const activity=useMemo(()=>rows.map(item=>({name:item.name.split(/\s+/)[0],completion:Math.max(0,Math.min(100,item.log_completion_rate)),pending:Math.max(0,item.pending_weekly_feedback_count)})),[rows]);
 const previewRows=[{name:"Sample A",completion:80,pending:2},{name:"Sample B",completion:55,pending:4},{name:"Sample C",completion:95,pending:1}];
 return <main className="min-h-screen bg-[#F4F6F9] p-4 text-slate-900 sm:p-6">
  <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-0 bg-[radial-gradient(ellipse_at_15%_10%,rgba(255,255,255,.95),transparent_42%),radial-gradient(ellipse_at_85%_18%,rgba(219,234,254,.48),transparent_38%),radial-gradient(ellipse_at_50%_100%,rgba(226,232,240,.58),transparent_50%)]"/>
  <div className="relative mx-auto max-w-[1500px] space-y-5">
   <header className="flex min-w-0 flex-nowrap items-center justify-between gap-4 overflow-x-auto rounded-[24px] border border-white/75 bg-white/45 px-5 py-4 backdrop-blur-2xl">
    <div className="min-w-0"><p className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-[.16em] text-slate-500">Workspace / Faculty Overview</p><h1 className="mt-1 whitespace-nowrap text-2xl font-semibold tracking-[-.02em] text-slate-950">Supervision overview</h1><p className="mt-1 whitespace-nowrap text-sm text-slate-600">{data?.faculty.name??"Faculty workspace"}{data?.faculty.department?` · ${data.faculty.department}`:""}</p></div>
    <button type="button" onClick={()=>void load()} disabled={busy} className="flex h-10 shrink-0 items-center gap-2 rounded-xl border border-white/90 bg-white/75 px-4 text-sm font-semibold text-slate-800 shadow-sm hover:bg-white disabled:opacity-60"><RefreshCw className={`size-4 ${busy?"animate-spin":""}`}/>Refresh</button>
   </header>
   {error&&<div role="alert" className="flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700"><span>{error}</span><button type="button" onClick={()=>void load()} className="font-semibold underline">Retry</button></div>}
   <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {metrics.map(metric=>{const Icon=metric.icon;const value=data?metric.value(data.kpis):null;return <article key={metric.label} className={card}><div className="flex items-center justify-between gap-3 text-sm text-slate-600"><span>{metric.label}</span><Icon aria-hidden="true" className="size-4 text-slate-500"/></div><p className="mt-4 text-3xl font-semibold tracking-[-.03em] tabular-nums text-slate-950">{busy?"…":value===null?"—":value.toLocaleString()}</p>{metric.label==="Pending Weekly Faculty Reviews"&&value!==null&&value>0&&<span className="mt-2 inline-flex rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-800">Action required</span>}{metric.label==="Reports Ready for Review"&&<p className="mt-2 text-xs text-slate-500">Cohort Griffin average: {data?.kpis.latest_griffin_average??"Not yet evaluated"}</p>}</article>;})}
   </section>
   <section className="grid gap-4 xl:grid-cols-2">
    <article className={card}><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold tracking-[-.02em]">Mentee log & feedback compliance</h2><p className="mt-1 text-xs text-slate-600">Live per-mentee log completion and outstanding weekly reviews.</p></div>{!rows.length&&<button type="button" onClick={()=>setPreview(v=>!v)} className="text-xs font-semibold text-blue-700">{preview?"Hide sample preview":"Sample Preview"}</button>}</div>
     <div className="mt-4 h-[260px]">{rows.length||preview?<ResponsiveContainer width="100%" height="100%"><BarChart data={rows.length?activity:previewRows} margin={{top:12,right:10,left:-18,bottom:2}}><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#cbd5e1" opacity={.5}/><XAxis dataKey="name" tick={{fontSize:11,fill:"#64748b"}} axisLine={false} tickLine={false}/><YAxis tick={{fontSize:11,fill:"#64748b"}} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:"rgba(255,255,255,.88)",backdropFilter:"blur(20px)",border:"1px solid rgba(255,255,255,.9)",borderRadius:12,boxShadow:"0 12px 28px rgba(15,23,42,.08)"}}/><Bar dataKey="completion" name="Log completion %" fill="#2563eb" radius={[6,6,0,0]}/><Bar dataKey="pending" name="Pending reviews" fill="#d97706" radius={[6,6,0,0]}/></BarChart></ResponsiveContainer>:<div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-300 text-sm text-slate-500">No mentee activity available yet.</div>}</div>
    </article>
    <article className={card}><h2 className="text-base font-semibold tracking-[-.02em]">Cohort Griffin score distribution</h2><p className="mt-1 text-xs text-slate-600">Published evaluations only. The current dashboard API does not expose individual scores.</p><div className="mt-4 flex min-h-[260px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-center"><p className="text-3xl font-semibold tabular-nums">{data?.kpis.latest_griffin_average??"—"}</p><p className="mt-1 text-xs text-slate-500">{data?.kpis.latest_griffin_average==null?"No evaluated cohort scores available":"Cohort average Griffin score"}</p><p className="mt-3 max-w-sm text-xs text-slate-500">Score distribution will appear when the faculty dashboard API provides evaluated report score records.</p></div></article>
   </section>
   <section className="grid gap-4 xl:grid-cols-[1.55fr_.75fr]">
    <article className={card}><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-semibold">Assigned mentees</h2><p className="mt-1 text-xs text-slate-600">Supervision roster · {rows.length} assigned</p></div><label className="relative"><span className="sr-only">Search mentees</span><Search aria-hidden="true" className="absolute left-3 top-3 size-4 text-slate-400"/><input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Search mentees" className="h-10 rounded-xl border border-white/90 bg-white/70 pl-9 pr-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-blue-600"/></label></div>
     <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[760px] border-collapse text-left text-sm"><thead><tr className="border-b border-slate-200 text-[11px] uppercase tracking-wide text-slate-500"><th className="py-3 pr-3 font-semibold">Mentee</th><th className="py-3 pr-3 font-semibold">Industry mentor</th><th className="py-3 pr-3 font-semibold">Log completion</th><th className="py-3 pr-3 font-semibold">Pending reviews</th><th className="py-3 text-right font-semibold">Action</th></tr></thead><tbody>{rows.map(mentee=><tr key={mentee.id} className="border-b border-slate-100 last:border-0"><td className="py-3 pr-3"><p className="font-semibold text-slate-900">{mentee.name}</p><p className="text-xs text-slate-500">{mentee.student_number} · {mentee.department||"Department unavailable"}</p></td><td className="py-3 pr-3 text-slate-600">{mentee.industry_mentor_name||"Not assigned"}</td><td className="py-3 pr-3"><div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-600" style={{width:`${Math.max(0,Math.min(100,mentee.log_completion_rate))}%`}}/></div><span className="tabular-nums text-xs text-slate-600">{mentee.log_completion_rate}%</span></div></td><td className="py-3 pr-3"><span className="tabular-nums">{mentee.pending_weekly_feedback_count}</span></td><td className="py-3 text-right"><Link to={`/faculty/mentees/${mentee.id}`} className="inline-flex rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white hover:bg-slate-700">Review Mentee</Link></td></tr>)}</tbody></table>{!rows.length&&<p className="py-9 text-center text-sm text-slate-500">{busy?"Loading supervision roster…":query?"No mentees match this search.":"No active mentees assigned."}</p>}</div>
    </article>
    <article className={card}><h2 className="text-base font-semibold">Pending reviews</h2><p className="mt-1 text-xs text-slate-600">Next actions in your supervision queue.</p><div className="mt-4 space-y-2">{(data?.needs_faculty_action??[]).map(action=><Link key={action.student_id} to={`/faculty/mentees/${action.student_id}`} className="block rounded-xl border border-slate-200/70 bg-white/55 p-3 hover:bg-white/80"><p className="text-sm font-semibold">{action.student_name}</p><p className="mt-1 text-xs text-slate-600">{action.count} weekly review(s) outstanding</p></Link>)}{data&&!data.needs_faculty_action.length&&<p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">No pending actions.</p>}</div></article>
   </section>
  </div>
 </main>;
}