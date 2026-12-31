import { useCallback, useEffect, useState } from "react";
import { apiRequest, ApiError, ensureActiveInstitutionId } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";
import { AlertCircle, ArrowRightLeft, Clock3, Users, X } from "lucide-react";

type Faculty = { id: number; account_id: string; name: string; email?: string; employee_number?: string | null; designation?: string | null; department_id?: string | null; employment_status: string };
type Mentorship = { id: number; student_id: number; faculty_id: number; is_active: boolean; is_primary: boolean; assigned_at: string; ended_at?: string | null; notes?: string | null };
type ApiItems<T> = { items: T[] };
const errorMessage = (error: unknown) => error instanceof ApiError ? error.message : "Kairos could not load this information.";

export default function FacultyMentorshipPage() {
  const { account } = useAuth();
  const [faculty, setFaculty] = useState<Faculty[]>([]);
  const [history, setHistory] = useState<Mentorship[]>([]);
  const [studentId, setStudentId] = useState("");
  const [facultyId, setFacultyId] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const institutionId = await ensureActiveInstitutionId();
      if (!institutionId) { setFaculty([]); setError("Select an institution before managing mentorship."); return; }
      const response = await apiRequest<ApiItems<Faculty>>(`/faculty-management?institution_id=${encodeURIComponent(institutionId)}`);
      setFaculty(response.items || []);
    } catch (e) { setError(errorMessage(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  const loadHistory = async (id: string) => {
    setStudentId(id); setHistoryOpen(true); setError("");
    try {
      const institutionId = await ensureActiveInstitutionId();
      if (!institutionId) throw new Error("Select an institution before viewing mentorship history.");
      const response = await apiRequest<ApiItems<Mentorship>>(`/faculty-management/students/${encodeURIComponent(id)}/mentorship-history`);
      setHistory(response.items || []);
    } catch (e) { setError(errorMessage(e)); }
  };
  const assign = async () => {
    if (!studentId || !facultyId || busy) return;
    setBusy(true); setError("");
    try {
      const institutionId = await ensureActiveInstitutionId();
      if (!institutionId) throw new Error("Select an institution before assigning a mentor.");
      await apiRequest("/faculty-management/faculty-mentorships/assign", { method: "POST", body: JSON.stringify({ student_id: Number(studentId), faculty_id: Number(facultyId), notes }) });
      await loadHistory(studentId);
      setNotes("");
    } catch (e) { setError(errorMessage(e)); }
    finally { setBusy(false); }
  };
  const visibleFaculty = faculty.filter((person) => [person.name, person.email || "", person.employee_number || "", person.designation || ""].join(" ").toLowerCase().includes(search.toLowerCase()));
  const admin = (account?.roles || []).some((r) => ["INSTITUTE_ADMIN", "INSTITUTION_ADMIN", "PLATFORM_ADMIN"].includes(r.toUpperCase()));

  return <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 text-slate-900 sm:px-6">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div><p className="text-xs font-semibold uppercase tracking-[.18em] text-blue-700">Faculty Management</p><h1 className="mt-1 text-3xl font-semibold tracking-tight">Mentorship & faculty roster</h1><p className="mt-2 text-sm text-slate-600">Institution-scoped faculty records and the full primary-mentor history.</p></div>
      <div className="rounded-2xl border border-white/80 bg-white/75 px-4 py-3 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl"><span className="text-xs text-slate-500">Faculty members</span><p className="text-2xl font-semibold tabular-nums">{faculty.length}</p></div>
    </header>
    {error && <div role="alert" className="flex gap-2 rounded-2xl border border-rose-200 bg-rose-50/90 p-3 text-sm text-rose-800"><AlertCircle className="size-4 shrink-0"/>{error}</div>}
    <section className="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-semibold">Faculty roster</h2><p className="text-sm text-slate-600">Only active faculty members of this institution are listed.</p></div><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search faculty…" className="h-10 w-full max-w-xs rounded-xl border border-slate-200 bg-white/80 px-3 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"/></div>
      <div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-3">Faculty member</th><th>Employee no.</th><th>Department</th><th>Status</th><th></th></tr></thead><tbody>{visibleFaculty.map((person)=><tr key={person.id} className="border-t border-slate-100"><td className="py-3"><p className="font-medium">{person.name}</p><p className="text-xs text-slate-500">{person.email}</p></td><td>{person.employee_number || "Not recorded"}</td><td>{person.department_id || "Unassigned"}</td><td><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">{person.employment_status}</span></td><td><span className="text-xs text-slate-400">Faculty record</span></td></tr>)}</tbody></table>{!visibleFaculty.length && <p className="py-8 text-center text-sm text-slate-500">No faculty match this search.</p>}</div>
    </section>
    <section className="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div><h2 className="font-semibold">Student mentorship history</h2><p className="text-sm text-slate-600">Enter a student database ID to view their mentor timeline. Faculty can view students assigned to them.</p></div>
        <div className="flex w-full gap-2 sm:w-auto"><input type="number" min="1" value={studentId} onChange={(e)=>setStudentId(e.target.value)} placeholder="Student ID" aria-label="Student ID" className="h-10 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white/80 px-3 text-sm sm:w-40"/><button disabled={!studentId.trim()} onClick={()=>void loadHistory(studentId.trim())} className="h-10 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40">View history</button></div>
      </div>
    </section>
    {admin && <section className="rounded-[28px] border border-white/80 bg-white/75 p-5 shadow-sm ring-1 ring-inset ring-white/95 backdrop-blur-xl"><div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-2xl bg-blue-50 text-blue-700"><ArrowRightLeft className="size-5"/></span><div><h2 className="font-semibold">Assign / reassign primary mentor</h2><p className="text-sm text-slate-600">A reassignment closes the prior active record and keeps it in history.</p></div></div><div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto]"><input type="number" min="1" value={studentId} onChange={(e)=>setStudentId(e.target.value)} placeholder="Student ID" className="h-11 rounded-xl border border-slate-200 bg-white/80 px-3 text-sm"/><select value={facultyId} onChange={(e)=>setFacultyId(e.target.value)} className="h-11 rounded-xl border border-slate-200 bg-white/80 px-3 text-sm"><option value="">Choose faculty mentor</option>{faculty.map((f)=><option value={f.id} key={f.id}>{f.name}</option>)}</select><input value={notes} onChange={(e)=>setNotes(e.target.value)} maxLength={4000} placeholder="Assignment notes (optional)" className="h-11 rounded-xl border border-slate-200 bg-white/80 px-3 text-sm"/><button disabled={busy || !studentId || !facultyId} onClick={()=>void assign()} className="h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Saving…" : "Assign mentor"}</button></div></section>}
    {historyOpen && <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/25 backdrop-blur-sm" role="presentation" onClick={(e)=>{if(e.target===e.currentTarget)setHistoryOpen(false);}}><aside className="h-full w-full max-w-xl overflow-y-auto border-l border-white/80 bg-white/85 p-6 shadow-2xl backdrop-blur-2xl" aria-label="Mentorship history"><div className="flex items-center justify-between"><div><p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Student #{studentId}</p><h2 className="text-xl font-semibold">Mentorship timeline</h2></div><button onClick={()=>setHistoryOpen(false)} aria-label="Close history" className="rounded-xl p-2 hover:bg-slate-100"><X className="size-5"/></button></div><div className="mt-6 space-y-4">{history.map((item)=><div key={item.id} className="relative rounded-2xl border border-slate-200 bg-white/80 p-4"><div className="flex items-center justify-between gap-3"><span className="font-medium">Faculty #{item.faculty_id}</span><span className={item.is_active ? "rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-700" : "rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600"}>{item.is_active ? "Active primary" : "Historical"}</span></div><p className="mt-2 text-xs text-slate-500"><Clock3 className="mr-1 inline size-3"/>Assigned {new Date(item.assigned_at).toLocaleString()}</p>{item.ended_at && <p className="mt-1 text-xs text-slate-500">Ended {new Date(item.ended_at).toLocaleString()}</p>}{item.notes && <p className="mt-3 text-sm text-slate-700">{item.notes}</p>}</div>)}{!history.length && <div className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500"><Users className="mx-auto mb-2 size-6"/>No mentorship history for this student.</div>}</div></aside></div>}
  </main>;
}
