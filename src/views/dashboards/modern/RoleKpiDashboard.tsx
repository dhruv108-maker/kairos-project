import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Activity, Award, BriefcaseBusiness, CalendarCheck, Clock3, GraduationCap, RefreshCw, ShieldCheck, Target, Users } from "lucide-react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { apiRequest, getRoleDashboard } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";

type Role = "student" | "faculty";
type Row = { id: string; status?: string; created_at?: string | null; work_date?: string | null; student_id?: number | string; total_score?: string };
type Summary = { portfolio?: { completeness?: { percentage?: number } }; internships?: { applications?: number; placements?: number }; active_mentorships?: number };
type Metric = { label: string; value: string; note: string; icon: typeof Activity; href: string };
const surface = "rounded-2xl border border-slate-200/80 bg-white/75 shadow-[0_2px_12px_rgba(15,23,42,.04),inset_0_1px_0_rgba(255,255,255,.95)] backdrop-blur-xl";
const sampleTrend = [{period:"Jul",primary:8,secondary:5},{period:"Aug",primary:12,secondary:9},{period:"Sep",primary:15,secondary:12},{period:"Oct",primary:19,secondary:17},{period:"Nov",primary:24,secondary:20},{period:"Dec",primary:29,secondary:27}];
const samplePipeline = [{stage:"Applied",count:18},{stage:"Shortlisted",count:12},{stage:"Interview",count:8},{stage:"Selected",count:5},{stage:"Active",count:4}];
const status = (row: Row) => (row.status || "").toUpperCase();
const count = (rows: Row[] | null, states: string[]) => rows === null ? "—" : String(rows.filter((row)=>states.includes(status(row))).length);
const monthTime = (value?: string | null) => value ? new Date(value).getTime() : NaN;

export default function RoleKpiDashboard({role="student"}:{role?:Role}) {
 const {account}=useAuth();
 const [summary,setSummary]=useState<Summary|null>(null);
 const [applications,setApplications]=useState<Row[]|null>(null);
 const [reports,setReports]=useState<Row[]|null>(null);
 const [logs,setLogs]=useState<Row[]|null>(null);
 const [placements,setPlacements]=useState<Row[]|null>(null);
 const [results,setResults]=useState<Row[]|null>(null);
 const [busy,setBusy]=useState(true);
 const [error,setError]=useState("");
 const [range,setRange]=useState<"30 days"|"6 months"|"12 months">("6 months");
 const [tab,setTab]=useState<"Action Required"|"Recent Reports & Griffin"|"3-Way Weekly Feedback">("Action Required");
 const [filter,setFilter]=useState<string|null>(null);
 const [preview,setPreview]=useState(false);
 const [personalize,setPersonalize]=useState(false);
 const [visible,setVisible]=useState({trends:true,pipeline:true,queue:true});
 useEffect(()=>{try{const saved=localStorage.getItem("kairos.dashboard.widgets.v2");if(saved)setVisible({...visible,...JSON.parse(saved)});}catch{/* storage can be unavailable in private browsing */}},[]);
 const toggle=(key:"trends"|"pipeline"|"queue")=>setVisible((current)=>{const next={...current,[key]:!current[key]};localStorage.setItem("kairos.dashboard.widgets.v2",JSON.stringify(next));return next;});
 const load=useCallback(async()=>{
  if(!account){setBusy(false);return;}
  setBusy(true);setError("");
  const safe=async<T,>(url:string):Promise<{items:T[]}|null>=>{try{return await apiRequest<{items:T[]}>(url);}catch{return null;}};
  try{
   setSummary(await getRoleDashboard(account) as Summary);
   if(role==="student"){
    const [a,r,l,p,s]=await Promise.all([safe<Row>("/modules/applications/tracker/me"),safe<Row>("/reports/me"),safe<Row>("/modules/internships/work-logs/me"),safe<Row>("/modules/internships/placements/me"),safe<Row>("/academic-results/me")]);
    setApplications(a?.items??null);setReports(r?.items??null);setLogs(l?.items??null);setPlacements(p?.items??null);setResults(s?.items??null);
   }else{
    const [p,r,l]=await Promise.all([safe<Row>("/faculty/me/placements"),safe<Row>("/reports/faculty/me"),safe<Row>("/modules/internships/work-logs/supervised")]);
    setPlacements(p?.items??null);setReports(r?.items??null);setLogs(l?.items??null);
   }
  }catch(cause){setError(cause instanceof Error?cause.message:"Dashboard data could not be loaded.");}
  finally{setBusy(false);}
 },[account,role]);
 useEffect(()=>{void load();},[load]);
 const firstName=account?.full_name?.trim().split(/\s+/)[0]||"there";
 const activeApps=count(applications,["PLANNED","APPLIED","ENQUIRY","REFERRAL","ASSESSMENT","INTERVIEW","SHORTLISTED"]);
 const pending=count(reports,["SUBMITTED","UNDER_EVALUATION","REVISION_REQUIRED"]);
 const submitted=count(logs,["SUBMITTED","INDUSTRY_REVIEWED","REVIEWED"]);
 const activePlacements=placements===null?"—":String(placements.filter((row)=>["ACTIVE","ONGOING"].includes(status(row))).length);
 const trend=useMemo(()=>{
  const length=range==="30 days"?5:range==="6 months"?6:12;const now=new Date();
  const points=Array.from({length},(_,i)=>{const d=new Date(now.getFullYear(),now.getMonth()-length+1+i,1);return{key:d.getFullYear()+"-"+d.getMonth(),period:d.toLocaleDateString(undefined,{month:"short"}),primary:0,secondary:0};});
  const lookup=new Map(points.map((point)=>[point.key,point]));
  (logs??[]).forEach((row)=>{const time=monthTime(row.work_date||row.created_at);if(!Number.isFinite(time))return;const d=new Date(time);const point=lookup.get(d.getFullYear()+"-"+d.getMonth());if(point)point.primary+=1;});
  (reports??[]).forEach((row)=>{const time=monthTime(row.created_at);if(!Number.isFinite(time))return;const d=new Date(time);const point=lookup.get(d.getFullYear()+"-"+d.getMonth());if(point)point.secondary+=1;});
  return points;
 },[logs,reports,range]);
 const pipeline=useMemo(()=>["Applied","Shortlisted","Interview","Selected","Active"].map((stage)=>({stage,count:applications?.filter((row)=>status(row)===stage.toUpperCase()).length??0})),[applications]);
 const sample=preview||(applications?.length===0&&logs?.length===0&&reports?.length===0);
 const cards:Metric[]=role==="student"?[
  {label:"PROFILE READINESS",value:summary?.portfolio?.completeness?.percentage==null?"—":Math.round(summary.portfolio.completeness.percentage)+"%",note:"Verified profile completion",icon:GraduationCap,href:"/student/profile"},
  {label:"ACTIVE APPLICATIONS",value:activeApps,note:"Opportunities in progress",icon:BriefcaseBusiness,href:"/student/applications"},
  {label:"LOGGED HOURS",value:submitted,note:"Submitted work log entries",icon:Clock3,href:"/internships/during"},
  {label:"WEEKLY REVIEWS",value:pending,note:"Reports awaiting review",icon:CalendarCheck,href:"/internships/during"},
  {label:"GRIFFIN SCORE",value:results?.[0]?.total_score?Number(results[0].total_score).toFixed(1):"—",note:"Latest published evaluation",icon:Award,href:"/student/performance"}
 ]:[
  {label:"ASSIGNED MENTEES",value:summary?.active_mentorships==null?"—":String(summary.active_mentorships),note:"Active supervision relationships",icon:Users,href:"/faculty/dashboard"},
  {label:"ACTIVE INTERNSHIPS",value:activePlacements,note:"Current supervised placements",icon:BriefcaseBusiness,href:"/faculty/progress"},
  {label:"PENDING REVIEWS",value:pending,note:"Reports awaiting faculty review",icon:CalendarCheck,href:"/faculty/progress"},
  {label:"SUBMITTED REPORTS",value:reports==null?"—":String(reports.length),note:"Reports in supervision scope",icon:Activity,href:"/faculty/progress"},
  {label:"COHORT GRIFFIN AVG",value:"—",note:"Published cohort evaluation average",icon:Target,href:"/faculty/progress"}
 ];
 const actions=role==="student"?[
  {title:"Continue your application tracker",detail:activeApps+" active application(s)",to:"/student/applications"},
  {title:"Review internship work log",detail:submitted+" submitted log(s)",to:"/internships/during"},
  {title:"Open Griffin evaluation",detail:"View your latest published evaluation",to:"/griffin/core"}
 ]:[
  {title:"Open supervision roster",detail:"Review assigned mentees and activity",to:"/faculty/dashboard"},
  {title:"Review submitted reports",detail:pending+" report(s) awaiting review",to:"/faculty/progress"},
  {title:"Inspect mentee Griffin records",detail:"Open supervision and evaluation workspace",to:"/faculty/progress"}
 ];
 return <main className="min-h-screen bg-[#F6F7F9] px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
  <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_12%_8%,rgba(221,231,218,.38),transparent_38%),radial-gradient(ellipse_at_88%_12%,rgba(219,234,254,.52),transparent_40%)]"/>
  <div className="mx-auto max-w-[1500px] space-y-5">
   <nav aria-label="Dashboard navigation" className={surface+" flex flex-wrap items-center justify-between gap-3 px-4 py-3"}><div className="flex flex-wrap items-center gap-5 text-xs font-semibold text-slate-600"><Link to="/dashboard" className="text-slate-950">Overview</Link>{role==="student"?<><Link to="/student/profile">Profile</Link><Link to="/student/applications">Applications</Link><Link to="/internships/during">Internship</Link></>:<><Link to="/faculty/dashboard">Supervision</Link><Link to="/faculty/progress">Reviews</Link></>}</div><span className="rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-[11px] font-semibold text-emerald-700">KAIROS v2 · Live</span></nav>
   <header className="flex flex-wrap items-end justify-between gap-4 px-1"><div><p className="text-[11px] font-semibold uppercase tracking-[.12em] text-slate-500">{role==="student"?"Student":"Faculty"} workspace · KAIROS v2</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">Good to see you, {firstName}</h1><p className="mt-1 text-sm text-slate-500">Your activity, evaluation and progress at a glance.</p></div><div className="flex items-center gap-2"><div className="relative"><button type="button" onClick={()=>setPersonalize((v)=>!v)} aria-expanded={personalize} className="rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs font-semibold shadow-sm">Personalize view</button>{personalize&&<div className="absolute right-0 z-20 mt-2 w-56 rounded-xl border border-slate-200 bg-white p-3 shadow-xl"><p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500">Visible widgets</p>{(["trends","pipeline","queue"] as const).map((key)=><label key={key} className="flex items-center gap-2 py-2 text-sm capitalize"><input type="checkbox" checked={visible[key]} onChange={()=>toggle(key)}/>{key==="trends"?"Activity trends":key==="pipeline"?"Pipeline chart":"Action queue"}</label>)}</div>}</div><button type="button" onClick={()=>void load()} disabled={busy} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white/80 px-3 py-2 text-xs font-semibold shadow-sm"><RefreshCw className={"size-3.5 "+(busy?"animate-spin":"")}/>Refresh</button></div></header>
   {error&&<div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
   <section aria-label="Key performance indicators" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">{cards.map((card)=>{const Icon=card.icon;return <Link key={card.label} to={card.href} className={surface+" group min-h-[142px] p-4 transition hover:-translate-y-0.5 hover:shadow-md"}><div className="flex items-center justify-between gap-2"><p className="text-[10px] font-semibold tracking-[.06em] text-slate-500">{card.label}</p><span className="rounded-lg bg-slate-100 p-2 text-slate-600"><Icon className="size-4"/></span></div><p className="mt-4 text-3xl font-bold tracking-tight tabular-nums text-slate-950">{busy?"…":card.value}</p><p className="mt-1 text-[11px] text-slate-500">{card.note}</p><span className="float-right text-xs text-slate-400 group-hover:text-slate-700">↗</span></Link>;})}</section>
   {visible.trends&&<section className={surface+" p-5"}><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 className="text-base font-semibold">Activity & Evaluation Trends</h2><p className="mt-1 text-xs text-slate-500">Monthly work-log activity and submitted report milestones.</p><button type="button" onClick={()=>setPreview((value)=>!value)} className="mt-2 text-[11px] font-semibold text-blue-700">{preview?"Show live data":"Preview sample data"}</button></div><div className="flex gap-1 rounded-xl bg-slate-100 p-1">{(["30 days","6 months","12 months"] as const).map((item)=><button key={item} type="button" onClick={()=>setRange(item)} className={"rounded-lg px-3 py-1.5 text-[11px] font-semibold "+(range===item?"bg-white text-slate-900 shadow-sm":"text-slate-500")}>{item}</button>)}</div></div><div className="mt-4 h-[270px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={sample?sampleTrend:trend} margin={{top:12,right:12,left:-20,bottom:0}}><defs><linearGradient id="kairosAmber" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#D97706" stopOpacity={.2}/><stop offset="100%" stopColor="#D97706" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#E2E8F0" vertical={false}/><XAxis dataKey="period" tick={{fontSize:11,fill:"#64748b"}} axisLine={false} tickLine={false}/><YAxis tick={{fontSize:11,fill:"#64748b"}} axisLine={false} tickLine={false}/><Tooltip contentStyle={{background:"rgba(255,255,255,.94)",backdropFilter:"blur(16px)",border:"1px solid #e2e8f0",borderRadius:12}}/><Legend/><Area type="monotone" dataKey="primary" name="Work logs" stroke="#D97706" fill="url(#kairosAmber)" strokeWidth={2.5}/><Line type="monotone" dataKey="secondary" name="Report milestones" stroke="#E11D48" strokeWidth={2.5} dot={false}/></AreaChart></ResponsiveContainer></div>{sample&&<p className="text-[10px] text-slate-400">Illustrative preview · live records replace sample values when available.</p>}</section>}
   <section className="grid gap-4 lg:grid-cols-2">
    {visible.pipeline&&<article className={surface+" p-5"}><div className="flex items-start justify-between gap-3"><div><h2 className="text-base font-semibold">Pipeline & stage distribution</h2><p className="mt-1 text-xs text-slate-500">Select a stage to filter the opportunity queue.</p></div>{filter&&<button type="button" onClick={()=>setFilter(null)} className="text-xs font-semibold text-rose-700">Clear filter</button>}</div><div className="mt-4 h-[250px]"><ResponsiveContainer width="100%" height="100%"><BarChart data={sample?samplePipeline:pipeline} onClick={(state)=>{const stage=state?.activeLabel;if(typeof stage==="string")setFilter((current)=>current===stage?null:stage);}} margin={{top:10,right:8,left:-20,bottom:0}}><CartesianGrid stroke="#E2E8F0" vertical={false}/><XAxis dataKey="stage" tick={{fontSize:10,fill:"#64748b"}} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{fontSize:10,fill:"#64748b"}} axisLine={false} tickLine={false}/><Tooltip/><Bar dataKey="count" fill="#E11D48" radius={[8,8,0,0]} maxBarSize={42}/></BarChart></ResponsiveContainer></div><p className="text-[11px] text-slate-500">{filter?"Filtered stage: "+filter:"Click a bar to select its stage."}</p></article>}
    {visible.queue&&<article className={surface+" p-5"}><div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold">Live action queue</h2><p className="mt-1 text-xs text-slate-500">Role-scoped next steps and module telemetry.</p></div><ShieldCheck className="size-5 text-emerald-600"/></div><div className="mt-4 flex flex-wrap gap-1 border-b border-slate-200 pb-2">{(["Action Required","Recent Reports & Griffin","3-Way Weekly Feedback"] as const).map((item)=><button type="button" key={item} onClick={()=>setTab(item)} className={"rounded-lg px-2.5 py-1.5 text-[10px] font-semibold "+(tab===item?"bg-slate-900 text-white":"text-slate-500 hover:bg-slate-100")}>{item}</button>)}</div><div className="mt-3 space-y-2">{(tab==="Action Required"?actions:tab==="Recent Reports & Griffin"?[{title:"Report and evaluation records",detail:(reports?.length??0)+" report record(s) available",to:role==="student"?"/griffin/core":"/faculty/progress"},{title:"Latest published score",detail:results?.[0]?.total_score?results[0].total_score+" points":"No published score available",to:"/student/performance"}]:[{title:"Weekly feedback workspace",detail:"Open the three-reviewer feedback workflow",to:role==="student"?"/internships/during":"/faculty/dashboard"}]).map((item)=><Link key={item.title} to={item.to} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/70 bg-white/65 p-3 transition hover:bg-white"><span><span className="block text-xs font-semibold text-slate-800">{item.title}</span><span className="mt-1 block text-[11px] text-slate-500">{item.detail}</span></span><span className="text-slate-400">↗</span></Link>)}</div></article>}
   </section>
   <footer className="flex items-center justify-between px-1 text-[10px] text-slate-400"><span>KAIROS v2 · {role==="student"?"Student analytics":"Faculty supervision"}</span><span>{busy?"Syncing live modules":"Data reflects available connected records"}</span></footer>
  </div>
 </main>;
}
