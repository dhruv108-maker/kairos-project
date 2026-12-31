import { useEffect, useState } from "react";
import { Link } from "react-router";
import { ClipboardCheck, RefreshCw, ArrowUpRight } from "lucide-react";
import { ApiError, apiRequest } from "@/api/kairos-client";
import StudentProfilePopupModal from "@/views/faculty/StudentProfilePopupModal";

type Review = { participation_id: number; student_id: number; student_name: string; internship_title: string; week_number: number; week_start: string; source_reviewers: string[] };
export default function FacultyReviewsPage() {
  const [items, setItems] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedStudent, setSelectedStudent] = useState<number | null>(null);
  const load = async () => {
    setLoading(true); setError("");
    try { const result = await apiRequest<{items: Review[]}>("/faculty/reviews/pending"); setItems(result.items); }
    catch (cause) { setError(cause instanceof ApiError ? cause.message : "Unable to load pending reviews."); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);
  return <main className="min-h-screen space-y-6 p-5 text-slate-900 md:p-8">
    <header className="flex flex-wrap items-end justify-between gap-4"><div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-700">Faculty workspace</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Pending reviews</h1><p className="mt-1 text-sm text-slate-600">Weekly feedback awaiting your review from currently assigned mentees.</p></div><button type="button" onClick={() => void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-white/70 bg-white/[0.28] px-4 py-2.5 text-sm font-semibold shadow-sm"><RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`}/>Refresh</button></header>
    <section className="rounded-3xl border border-white/75 bg-white/60 p-5 shadow-sm backdrop-blur-[14px]"><div className="flex items-center gap-3"><div className="rounded-2xl bg-blue-50 p-3 text-blue-700"><ClipboardCheck className="size-5"/></div><div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Review queue</p><p className="text-3xl font-semibold tabular-nums">{items.length}</p></div></div>
    {error && <p role="alert" className="mt-4 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
    {loading ? <p className="py-10 text-center text-sm text-slate-500">Loading review queue…</p> : items.length === 0 ? <div className="py-12 text-center"><p className="font-semibold">You’re all caught up</p><p className="mt-1 text-sm text-slate-500">No assigned mentee weeks are waiting for faculty feedback.</p></div> : <div className="mt-4 divide-y divide-slate-200/70 [content-visibility:auto] [contain-intrinsic-size:0_72px]">{items.map(item => <article key={`${item.participation_id}-${item.week_number}`} style={{contentVisibility:"auto",containIntrinsicSize:"0 72px"}} className="flex flex-wrap items-center justify-between gap-4 py-4"><div><button type="button" onClick={() => setSelectedStudent(item.student_id)} className="font-semibold text-left hover:text-blue-700 hover:underline">{item.student_name}</button><p className="mt-1 text-sm text-slate-600">{item.internship_title} · Week {item.week_number}</p><p className="mt-1 text-xs text-slate-500">Week commencing {item.week_start} · Evidence: {item.source_reviewers.join(", ")}</p></div><Link to={`/faculty/mentees/${item.student_id}`} className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold hover:border-blue-300 hover:text-blue-700">Review mentee <ArrowUpRight className="size-3.5"/></Link></article>)}</div>}</section>
    {selectedStudent !== null && <StudentProfilePopupModal studentId={selectedStudent} onClose={() => setSelectedStudent(null)} onOpenWorkspace={() => { window.location.assign(`/faculty/mentees/${selectedStudent}`); }}/>} 
  </main>;
}
