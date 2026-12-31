import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { Search, Users, ArrowUpRight, RefreshCw } from "lucide-react";
import { ApiError, apiRequest } from "@/api/kairos-client";
import StudentProfilePopupModal from "@/views/faculty/StudentProfilePopupModal";

type Mentee = {
  id: number;
  student_number: string;
  name: string;
  email: string;
  department?: string | null;
  programme?: string | null;
  internship_status: string;
  industry_mentor_name?: string | null;
  log_completion_rate: number;
  pending_weekly_feedback_count: number;
};

export default function FacultyMenteesListPage() {
  const [items, setItems] = useState<Mentee[]>([]);
  const [search, setSearch] = useState("");
  const [history, setHistory] = useState(false);
  const [status, setStatus] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await apiRequest<{ items: Mentee[] }>(`/faculty/mentees?include_history=${history}`);
      setItems(result.items);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "Unable to load assigned mentees.");
    } finally {
      setLoading(false);
    }
  }, [history]);

  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => items.filter((item) => {
    const query = search.trim().toLowerCase();
    const matchesQuery = !query || [item.name, item.email, item.student_number, item.department ?? "", item.programme ?? ""].some((value) => value.toLowerCase().includes(query));
    return matchesQuery && (status === "all" || item.internship_status === status);
  }), [items, search, status]);

  return <main className="min-h-screen space-y-6 p-5 text-slate-900 md:p-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-700">Faculty workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Assigned mentees</h1><p className="mt-1 text-sm text-slate-600">A live supervision roster across your active and previous assignments.</p></div>
      <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/70 bg-white/[0.28] px-4 py-2.5 text-sm font-semibold shadow-sm  disabled:opacity-50"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`}/>Refresh</button>
    </header>
    <section className="grid gap-3 sm:grid-cols-3">
      <div className="rounded-2xl border border-white/70 bg-white/[0.28] p-4 "><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Mentees shown</p><p className="mt-2 text-3xl font-semibold tabular-nums">{filtered.length}</p></div>
      <div className="rounded-2xl border border-white/70 bg-white/[0.28] p-4 "><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Internships active</p><p className="mt-2 text-3xl font-semibold tabular-nums">{filtered.filter(x => x.internship_status === "active").length}</p></div>
      <div className="rounded-2xl border border-white/70 bg-white/[0.28] p-4 "><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Reviews pending</p><p className="mt-2 text-3xl font-semibold tabular-nums">{filtered.reduce((sum, x) => sum + x.pending_weekly_feedback_count, 0)}</p></div>
    </section>
    <section className="rounded-3xl border border-white/75 bg-white/60 p-4 shadow-sm backdrop-blur-[14px] md:p-5">
      <div className="flex flex-wrap gap-3">
        <label className="relative min-w-56 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400"/><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email, student ID…" className="h-11 w-full rounded-xl border border-slate-200 bg-white/80 pl-9 pr-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"/></label>
        <select value={status} onChange={event => setStatus(event.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="all">All internship statuses</option><option value="active">Active internship</option><option value="none">No active internship</option></select>
        <label className="flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm"><input type="checkbox" checked={history} onChange={event => setHistory(event.target.checked)}/>Include history</label>
      </div>
      {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
      {loading ? <p className="py-12 text-center text-sm text-slate-500">Loading supervision roster…</p> : filtered.length === 0 ? <div className="py-14 text-center"><Users className="mx-auto size-8 text-slate-300"/><p className="mt-3 font-semibold">No mentees match this view</p><p className="mt-1 text-sm text-slate-500">Try another search or include historical assignments.</p></div> : <div className="mt-4 divide-y divide-slate-200/70 [content-visibility:auto] [contain-intrinsic-size:0_72px]">{filtered.map(item => <article key={item.id} style={{contentVisibility:"auto",containIntrinsicSize:"0 72px"}} className="flex flex-wrap items-center justify-between gap-4 py-4"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={() => setSelectedStudent(item.id)} className="font-semibold text-left hover:text-blue-700 hover:underline">{item.name}</button><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600">#{item.student_number}</span>{item.internship_status === "active" && <span className="rounded-full bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-700">Internship active</span>}</div><p className="mt-1 text-sm text-slate-500">{item.department ?? "Department not set"}{item.programme ? ` · ${item.programme}` : ""} · {item.email}</p><div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500"><span>Industry mentor: {item.industry_mentor_name ?? "Not assigned"}</span><span>Log completion: {item.log_completion_rate}%</span><span>Pending reviews: {item.pending_weekly_feedback_count}</span></div><div className="mt-2 h-1.5 max-w-sm overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-blue-500" style={{ width: `${Math.min(100, Math.max(0, item.log_completion_rate))}%` }}/></div></div><Link to={`/faculty/mentees/${item.id}`} className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:border-blue-300 hover:text-blue-700">Open workspace <ArrowUpRight className="size-3.5"/></Link></article>)}</div>}
    </section>
    {selectedStudent !== null && <StudentProfilePopupModal studentId={selectedStudent} onClose={() => setSelectedStudent(null)} onOpenWorkspace={() => { window.location.assign(`/faculty/mentees/${selectedStudent}`); }}/>} 
  </main>;
}
