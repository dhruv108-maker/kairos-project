import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";
import { BriefcaseBusiness, CheckCircle2, Clock3, Send } from "lucide-react";

type Opportunity = { id: string; provider_id: string; company_name: string; title: string; description: string; location: string; stipend_amount: string; application_deadline: string; starts_on?: string | null; ends_on?: string | null };
type ItemResponse = { items: Opportunity[] };
type Application = { id: string; status: string; student_name?: string; opportunity_title?: string; company_name?: string };
type AppsResponse = { items: Application[] };
const errorText = (e: unknown) => e instanceof ApiError ? e.message : "Unable to reach Kairos.";

export default function InternshipHubPage() {
  const { account } = useAuth();
  const [items, setItems] = useState<Opportunity[]>([]);
  const [apps, setApps] = useState<Application[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const admin = (account?.roles || []).some((r) => ["INSTITUTE_ADMIN","INSTITUTION_ADMIN","PLATFORM_ADMIN"].includes(r.toUpperCase()));
  const student = (account?.roles || []).some((r) => r.toUpperCase() === "STUDENT");
  const load = useCallback(async () => {
    setError("");
    try {
      const list = await apiRequest<ItemResponse>("/internships/opportunities");
      setItems(list.items || []);
      if (admin) { const pipeline = await apiRequest<AppsResponse>("/internships/applications"); setApps(pipeline.items || []); }
    } catch (e) { setError(errorText(e)); }
  }, [admin]);
  useEffect(() => { void load(); }, [load]);
  const apply = async (id: string) => {
    setBusy(id); setError("");
    try { await apiRequest(`/internships/opportunities/${encodeURIComponent(id)}/apply`, { method: "POST" }); }
    catch (e) { setError(errorText(e)); }
    finally { setBusy(""); }
  };
  const select = async (applicationId: string) => {
    setBusy(applicationId); setError("");
    try {
      await apiRequest(`/internships/applications/${encodeURIComponent(applicationId)}/select`, { method: "POST", body: JSON.stringify({ start_date: start || undefined, end_date: end || undefined }) });
      await load();
    } catch (e) { setError(errorText(e)); }
    finally { setBusy(""); }
  };
  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 text-slate-900 sm:px-6">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-700">Internship Management</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">Internship hub</h1><p className="mt-2 text-sm text-slate-600">Institution opportunities, applications and approved participation supervision.</p></div><div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3 ring-1 ring-inset ring-white/95 backdrop-blur-xl"><BriefcaseBusiness className="inline size-4 text-blue-700"/><span className="ml-2 text-sm font-semibold">{items.length} published opportunities</span></div></header>
    {error && <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50/90 p-3 text-sm text-rose-800">{error}</div>}
    <section className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{items.map((opp)=><article key={opp.id} className="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-blue-700">{opp.company_name}</p><h2 className="mt-1 text-lg font-semibold">{opp.title}</h2></div><span className="rounded-xl bg-blue-50 p-2 text-blue-700"><BriefcaseBusiness className="size-5"/></span></div><p className="mt-3 line-clamp-3 text-sm leading-6 text-slate-600">{opp.description}</p><div className="mt-4 flex flex-wrap gap-2 text-xs text-slate-600"><span className="rounded-full bg-slate-100 px-3 py-1">{opp.location}</span><span className="rounded-full bg-slate-100 px-3 py-1">₹{opp.stipend_amount}</span><span className="rounded-full bg-slate-100 px-3 py-1">Apply by {opp.application_deadline}</span></div>{student && <button disabled={busy===opp.id} onClick={()=>void apply(opp.id)} className="mt-5 flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white disabled:opacity-40"><Send className="size-4"/>{busy===opp.id?"Applying…":"Apply now"}</button>}</article>)}{!items.length && <div className="col-span-full rounded-[28px] border border-dashed border-slate-300 bg-white/50 p-12 text-center text-sm text-slate-500">No published opportunities are available to this institution yet.</div>}</section>
    {admin && <section className="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl"><div className="flex items-center gap-2"><Clock3 className="size-5 text-blue-700"/><div><h2 className="font-semibold">Application pipeline</h2><p className="text-sm text-slate-600">Selecting an application creates the placement and participation together.</p></div></div><div className="mt-4 grid gap-3 sm:grid-cols-2"><label className="text-xs font-medium text-slate-600">Placement start<input type="date" value={start} onChange={(e)=>setStart(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"/></label><label className="text-xs font-medium text-slate-600">Placement end<input type="date" value={end} onChange={(e)=>setEnd(e.target.value)} className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm"/></label></div><div className="mt-4 divide-y divide-slate-100">{apps.map((app)=><div key={app.id} className="flex flex-wrap items-center justify-between gap-3 py-3"><div><p className="font-medium">{app.student_name || "Student"} · {app.opportunity_title || "Application"}</p><p className="text-xs text-slate-500">{app.company_name} · {app.status}</p></div><button disabled={busy===app.id} onClick={()=>void select(app.id)} className="inline-flex h-9 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold hover:bg-slate-50 disabled:opacity-40"><CheckCircle2 className="size-4"/>Select & create participation</button></div>)}{!apps.length && <p className="py-8 text-center text-sm text-slate-500">No pending applications are in this pipeline.</p>}</div></section>}
  </main>;
}
