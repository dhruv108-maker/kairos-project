import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { apiRequest, ApiError } from "@/api/kairos-client";
import { CalendarClock, Check, Clock3, ExternalLink, Plus, Search, Send } from "lucide-react";

type Category = "foreign_institute" | "external_internship" | "research_lab" | "scholarship" | "other";
type Status = "drafting" | "applied" | "follow_up_sent" | "interview" | "offer" | "rejected" | "withdrawn";
type Reminder = { id:string; external_application_id:string; title:string; reminder_type:string; remind_at:string; is_completed:boolean; completed_at:string|null };
type Application = { id:string; category:Category; organization_name:string; country_or_location:string|null; program_or_role_title:string; application_url:string|null; contact_person_name:string|null; contact_email:string|null; status:Status; applied_date:string|null; deadline_date:string|null; notes:string|null; reminders:Reminder[] };
type ReminderResponse = { items:Reminder[]; completed:Reminder[]; overdue_count:number };
const endpoint="/student/external-applications";
const categories: Array<{value:Category|"all";label:string}> = [
  {value:"all",label:"All"}, {value:"foreign_institute",label:"Foreign Institutes"},
  {value:"external_internship",label:"External Internships"}, {value:"research_lab",label:"Research Labs"},
  {value:"scholarship",label:"Scholarships"},
];
const stages: Status[]=["drafting","applied","follow_up_sent","interview","offer","rejected","withdrawn"];
const label=(value:string)=>value.replace(/_/g," ").replace(/\b\w/g,(x:string)=>x.toUpperCase());
const dateOnly=(value:string|null)=>value?new Date(value+"T12:00:00").toLocaleDateString(undefined,{day:"numeric",month:"short",year:"numeric"}):"No deadline";
const dayDistance=(value:string|null)=>value?Math.ceil((new Date(value+"T23:59:59").getTime()-Date.now())/86400000):null;
const glass="rounded-[22px] border border-white/75 bg-white/[0.42] shadow-[0_12px_32px_rgba(15,23,42,.055),inset_0_1px_0_rgba(255,255,255,.9)] backdrop-blur-2xl";
const emptyForm={category:"foreign_institute" as Category,organization_name:"",country_or_location:"",program_or_role_title:"",application_url:"",contact_person_name:"",contact_email:"",status:"drafting" as Status,applied_date:"",deadline_date:"",notes:""};

export default function ExternalApplicationsPage(){
 const [items,setItems]=useState<Application[]>([]);
 const [reminders,setReminders]=useState<ReminderResponse>({items:[],completed:[],overdue_count:0});
 const [category,setCategory]=useState<Category|"all">("all");
 const [status,setStatus]=useState<Status|"all">("all");
 const [search,setSearch]=useState("");
 const [form,setForm]=useState(emptyForm);
 const [editing,setEditing]=useState(false);
 const [saving,setSaving]=useState(false);
 const [error,setError]=useState("");
 const [reminderFor,setReminderFor]=useState<string|null>(null);
 const [reminderTitle,setReminderTitle]=useState("");
 const [reminderAt,setReminderAt]=useState("");
 const [showCompleted,setShowCompleted]=useState(false);

 const load=useCallback(async()=>{
  setError("");
  try{
   const params=new URLSearchParams();
   if(category!=="all")params.set("category",category);
   if(status!=="all")params.set("status",status);
   if(search.trim())params.set("search",search.trim());
   const [apps,upcoming]=await Promise.all([
    apiRequest<{items:Application[]}>(endpoint+(params.toString()?"?"+params.toString():"")),
    apiRequest<ReminderResponse>(endpoint+"/reminders/upcoming")
   ]);
   setItems(apps.items);setReminders(upcoming);
  }catch(cause){setError(cause instanceof ApiError?cause.message:"Could not load external applications.");}
 },[category,status,search]);
 useEffect(()=>{void load();},[load]);

 const summary=useMemo(()=>{
  const now=new Date();const week=new Date(now.getTime()+7*86400000);
  return {
   total:items.length,
   foreign:items.filter(x=>x.category==="foreign_institute").length,
   deadlines:items.filter(x=>x.deadline_date&&new Date(x.deadline_date+"T23:59:59")>=now&&new Date(x.deadline_date+"T00:00:00")<=week).length,
   due:reminders.items.length
  };
 },[items,reminders]);
 const mutate=async(path:string,method:string,body?:unknown)=>{
  setSaving(true);setError("");
  try{await apiRequest(path,{method,...(body===undefined?{}:{body:JSON.stringify(body)})});await load();}
  catch(cause){setError(cause instanceof ApiError?cause.message:"The change could not be saved.");}
  finally{setSaving(false);}
 };
 const submitApplication=async(event:FormEvent)=>{
  event.preventDefault();setSaving(true);setError("");
  try{
   await apiRequest(endpoint,{method:"POST",body:JSON.stringify({...form,country_or_location:form.country_or_location||null,application_url:form.application_url||null,contact_person_name:form.contact_person_name||null,contact_email:form.contact_email||null,applied_date:form.applied_date||null,deadline_date:form.deadline_date||null,notes:form.notes||null})});
   setEditing(false);setForm(emptyForm);await load();
  }catch(cause){setError(cause instanceof ApiError?cause.message:"Application could not be saved.");}
  finally{setSaving(false);}
 };
 const addReminder=async(event:FormEvent)=>{
  event.preventDefault();if(!reminderFor)return;
  await mutate(endpoint+"/"+reminderFor+"/reminders","POST",{title:reminderTitle,reminder_type:"follow_up",remind_at:new Date(reminderAt).toISOString()});
  setReminderFor(null);setReminderTitle("");setReminderAt("");
 };
 const currentTime=new Date().getTime();
 const today=new Date(currentTime).toDateString();
 const dueToday=reminders.items.filter(x=>!x.is_completed&&new Date(x.remind_at).toDateString()===today);
 const overdue=reminders.items.filter(x=>!x.is_completed&&new Date(x.remind_at).getTime()<currentTime);
 const next=reminders.items.filter(x=>!x.is_completed&&new Date(x.remind_at).getTime()>=currentTime&&new Date(x.remind_at).getTime()<=currentTime+7*86400000);
 const reminderRow=(item:Reminder)=> <article key={item.id} className="rounded-2xl border border-white/80 bg-white/55 p-3">
  <div className="flex items-start gap-2"><button type="button" aria-label={item.is_completed?"Reopen reminder":"Complete reminder"} onClick={()=>void mutate(endpoint+"/reminders/"+item.id,"PATCH",{is_completed:!item.is_completed})} className={"mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border "+(item.is_completed?"border-emerald-500 bg-emerald-500 text-white":"border-slate-300 bg-white")}><Check className="size-3"/></button>
   <div className="min-w-0 flex-1"><p className={"text-sm font-semibold "+(item.is_completed?"text-slate-400 line-through":"text-slate-800")}>{item.title}</p><p className="mt-1 text-[11px] text-slate-500">{new Date(item.remind_at).toLocaleString(undefined,{dateStyle:"medium",timeStyle:"short"})}</p>
   {!item.is_completed&&<div className="mt-2 flex flex-wrap gap-1.5">{[1,3,7].map(days=><button key={days} type="button" disabled={saving} onClick={()=>void mutate(endpoint+"/reminders/"+item.id,"PATCH",{snooze_days:days})} className="rounded-full border border-white/90 bg-white/70 px-2 py-1 text-[10px] font-semibold text-slate-600 hover:bg-white">+{days}d</button>)}</div>}</div></div>
 </article>;

 return <main className="min-h-screen bg-[#F8FAFC] px-4 py-6 text-slate-900 sm:px-6 lg:px-8">
  <header className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="text-[11px] font-bold uppercase tracking-[.16em] text-blue-700">Student workspace · Off-portal tracking</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">External Applications</h1><p className="mt-1 text-sm text-slate-500">Keep foreign institutes, research labs, scholarships and independent opportunities in one place.</p></div><button type="button" onClick={()=>setEditing(true)} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-slate-900/10"><Plus className="size-4"/>Add Application</button></header>
  {error&&<p role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
  <section className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
   {[["TOTAL EXTERNAL APPS",summary.total,"Tracked applications"],["FOREIGN INSTITUTES",summary.foreign,"Universities and institutes"],["UPCOMING DEADLINES (7D)",summary.deadlines,"Next seven days"],["DUE REMINDERS",summary.due,"Overdue and next 14 days"]].map(([title,value,note],i)=><article key={String(title)} className={glass+" relative overflow-hidden p-4"}><p className="text-[10px] font-bold tracking-[.1em] text-slate-500">{title}</p><p className="mt-2 text-3xl font-bold tabular-nums">{value}</p><p className="mt-1 text-xs text-slate-500">{note}</p>{i===3&&Number(value)>0&&<span className="absolute right-3 top-3 rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">Action due</span>}</article>)}
  </section>
  <div className="grid gap-5 lg:grid-cols-12">
   <section className="space-y-4 lg:col-span-8">
    <div className={glass+" p-4"}>
     <div className="flex flex-wrap gap-2">{categories.map(item=><button key={item.value} type="button" onClick={()=>setCategory(item.value)} className={"rounded-full border px-3 py-1.5 text-xs font-semibold "+(category===item.value?"border-slate-900 bg-slate-900 text-white":"border-white/80 bg-white/55 text-slate-600")}>{item.label}</button>)}</div>
     <div className="mt-3 flex flex-col gap-2 sm:flex-row"><label className="relative min-w-0 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search organization, program or country" className="h-10 w-full rounded-xl border border-white/80 bg-white/55 pl-9 pr-3 text-sm outline-none focus:border-blue-300"/></label><select value={status} onChange={e=>setStatus(e.target.value as Status|"all")} aria-label="Filter application status" className="h-10 rounded-xl border border-white/80 bg-white/65 px-3 text-sm"><option value="all">All statuses</option>{stages.map(x=><option key={x} value={x}>{label(x)}</option>)}</select></div>
    </div>
    {items.length===0?<div className={glass+" p-10 text-center"}><CalendarClock className="mx-auto size-8 text-slate-400"/><h2 className="mt-3 font-semibold">No external applications yet</h2><p className="mt-1 text-sm text-slate-500">Add your first university, lab, internship or scholarship application.</p></div>:items.map(item=>{
     const days=dayDistance(item.deadline_date);
     return <article key={item.id} className={glass+" p-4 sm:p-5"}>
      <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{item.organization_name}</h2>{item.country_or_location&&<span className="rounded-full border border-white/90 bg-white/65 px-2.5 py-1 text-[10px] font-semibold text-slate-600">{item.country_or_location}</span>}</div><p className="mt-1 text-sm text-slate-600">{item.program_or_role_title}</p><p className="mt-1 text-[11px] text-slate-400">{label(item.category)}</p></div><select aria-label={"Status for "+item.organization_name} value={item.status} disabled={saving} onChange={e=>void mutate(endpoint+"/"+item.id,"PATCH",{status:e.target.value})} className="rounded-xl border border-white/80 bg-white/65 px-3 py-2 text-xs font-semibold">{stages.map(x=><option key={x} value={x}>{label(x)}</option>)}</select></div>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">{item.contact_person_name&&<span>Contact: {item.contact_email?<a className="font-semibold text-blue-700 hover:underline" href={"mailto:"+item.contact_email}>{item.contact_person_name}</a>:item.contact_person_name}</span>}{item.deadline_date&&<span className={"rounded-full px-2.5 py-1 font-semibold "+(days!==null&&days<0?"bg-rose-100 text-rose-700":days!==null&&days<=7?"bg-amber-100 text-amber-800":"bg-white/65 text-slate-600")}>{days!==null&&days<0?Math.abs(days)+"d overdue":days===0?"Due today":days+"d left"} · {dateOnly(item.deadline_date)}</span>}{item.application_url&&<a href={item.application_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-700">Application link <ExternalLink className="size-3"/></a>}</div>
      {item.notes&&<p className="mt-3 whitespace-pre-wrap text-xs leading-5 text-slate-600">{item.notes}</p>}
      <div className="mt-4 flex items-center justify-between border-t border-white/60 pt-3"><span className="text-[11px] text-slate-400">{item.reminders.length} reminders</span><button type="button" onClick={()=>setReminderFor(item.id)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/80 bg-white/65 px-3 py-2 text-xs font-semibold text-slate-700"><Plus className="size-3.5"/>Add reminder</button></div>
     </article>;
    })}
   </section>
   <aside className="space-y-4 lg:col-span-4">
    <section className={glass+" p-4"}><div className="flex items-center justify-between"><h2 className="font-semibold">Smart Reminders</h2><span className="rounded-full bg-amber-100 px-2 py-1 text-[10px] font-bold text-amber-800">{reminders.overdue_count} overdue</span></div>
     <div className="mt-4 space-y-4"><div><h3 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-rose-600">Overdue</h3><div className="space-y-2">{overdue.length?overdue.map(reminderRow):<p className="text-xs text-slate-400">Nothing overdue.</p>}</div></div>
     <div><h3 className="mb-2 text-[10px] font-bold uppercase tracking-widest text-slate-600">Due Today & Next 7 Days</h3><div className="space-y-2">{[...dueToday,...next.filter(x=>!dueToday.some(y=>y.id===x.id))].length?[...dueToday,...next.filter(x=>!dueToday.some(y=>y.id===x.id))].map(reminderRow):<p className="text-xs text-slate-400">No upcoming reminders.</p>}</div></div>
     <div><button type="button" onClick={()=>setShowCompleted(x=>!x)} className="mb-2 text-[10px] font-bold uppercase tracking-widest text-emerald-700">Completed · {reminders.completed.length} {showCompleted?"−":"+"}</button>{showCompleted&&<div className="space-y-2">{reminders.completed.map(reminderRow)}</div>}</div></div>
    </section>
    <section className={glass+" p-4"}><div className="flex items-center gap-2"><Clock3 className="size-4 text-blue-700"/><h2 className="font-semibold">Reminder rhythm</h2></div><p className="mt-2 text-xs leading-5 text-slate-500">Schedule a follow-up after sending an email, prepare for an interview, or keep a document deadline visible.</p></section>
   </aside>
  </div>
  {editing&&<div role="presentation" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm"><form onSubmit={submitApplication} className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-3xl border border-white/80 bg-white/90 p-5 shadow-2xl backdrop-blur-2xl"><div className="flex items-center justify-between"><h2 className="text-xl font-semibold">Add external application</h2><button type="button" onClick={()=>setEditing(false)} className="rounded-lg px-3 py-1 text-sm text-slate-500">Close</button></div><div className="mt-4 grid gap-3 sm:grid-cols-2">
   <label className="text-xs font-semibold text-slate-600">Category<select required value={form.category} onChange={e=>setForm({...form,category:e.target.value as Category})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm">{categories.filter(x=>x.value!=="all").map(x=><option key={x.value} value={x.value}>{x.label}</option>)}</select></label>
   <label className="text-xs font-semibold text-slate-600">Organization<input required maxLength={255} value={form.organization_name} onChange={e=>setForm({...form,organization_name:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Program / role<input required value={form.program_or_role_title} onChange={e=>setForm({...form,program_or_role_title:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Country / location<input value={form.country_or_location} onChange={e=>setForm({...form,country_or_location:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Application URL<input type="url" value={form.application_url} onChange={e=>setForm({...form,application_url:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Contact person<input value={form.contact_person_name} onChange={e=>setForm({...form,contact_person_name:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Contact email<input type="email" value={form.contact_email} onChange={e=>setForm({...form,contact_email:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Applied date<input type="date" value={form.applied_date} onChange={e=>setForm({...form,applied_date:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Deadline<input type="date" value={form.deadline_date} onChange={e=>setForm({...form,deadline_date:e.target.value})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm"/></label>
   <label className="text-xs font-semibold text-slate-600">Status<select value={form.status} onChange={e=>setForm({...form,status:e.target.value as Status})} className="mt-1 h-10 w-full rounded-xl border bg-white px-3 text-sm">{stages.map(x=><option key={x} value={x}>{label(x)}</option>)}</select></label>
   <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Notes<textarea rows={3} value={form.notes} onChange={e=>setForm({...form,notes:e.target.value})} className="mt-1 w-full rounded-xl border bg-white p-3 text-sm"/></label>
   </div><button disabled={saving} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><Send className="size-4"/>Save application</button></form></div>}
  {reminderFor&&<div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/30 p-4 backdrop-blur-sm"><form onSubmit={addReminder} className="w-full max-w-md rounded-3xl border border-white/80 bg-white/90 p-5 shadow-2xl"><h2 className="text-lg font-semibold">Add a reminder</h2><label className="mt-4 block text-xs font-semibold text-slate-600">Reminder title<input required value={reminderTitle} onChange={e=>setReminderTitle(e.target.value)} className="mt-1 h-10 w-full rounded-xl border px-3 text-sm"/></label><label className="mt-3 block text-xs font-semibold text-slate-600">Remind at<input required type="datetime-local" value={reminderAt} onChange={e=>setReminderAt(e.target.value)} className="mt-1 h-10 w-full rounded-xl border px-3 text-sm"/></label><div className="mt-4 flex gap-2"><button disabled={saving} className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">Save reminder</button><button type="button" onClick={()=>setReminderFor(null)} className="rounded-xl border px-4 py-2 text-sm">Cancel</button></div></form></div>}
 </main>;
}
