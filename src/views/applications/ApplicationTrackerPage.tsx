import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { BriefcaseBusiness, CalendarDays, Check, ExternalLink, FileText, Plus, Search, Share2, Users, X } from "lucide-react";
import { apiRequest, ApiError } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

type Source = "KAIROS_PORTAL" | "STUDENT_MANUAL" | "FACULTY_SHARED";
type Status = "SHARED" | "PLANNED" | "APPLIED" | "ASSESSMENT" | "INTERVIEW" | "OFFER" | "OFFERED" | "REJECTED" | "WITHDRAWN" | "ENQUIRY" | "REFERRAL";
type Student = { id: number; name: string; enrollment_number: string };
type RecordItem = {
  id: string; source_type: Source; organization: string; role_title: string; location?: string | null;
  application_url?: string | null; reference_id?: string | null; application_channel?: string | null;
  application_date?: string | null; status: Status; latest_update?: string | null; notes?: string | null;
  student?: Student;
};
type FormValues = {
  organization: string; role_title: string; location: string; application_url: string;
  reference_id: string; application_channel: string; application_date: string;
  status: Status; latest_update: string; notes: string;
};
const blank: FormValues = { organization: "", role_title: "", location: "", application_url: "", reference_id: "", application_channel: "", application_date: new Date().toISOString().slice(0, 10), status: "APPLIED", latest_update: "", notes: "" };
const statusLabels: Record<Status, string> = { SHARED: "Shared · not applied", PLANNED: "Planning", APPLIED: "Applied", ASSESSMENT: "Assessment", INTERVIEW: "Interview", OFFER: "Offer", OFFERED: "Offer", REJECTED: "Rejected", WITHDRAWN: "Withdrawn", ENQUIRY: "Enquiry", REFERRAL: "Referral" };
const statusTone: Record<Status, string> = {
  SHARED: "bg-violet-50 text-violet-700 ring-violet-200", PLANNED: "bg-slate-100 text-slate-700 ring-slate-200",
  APPLIED: "bg-sky-50 text-sky-700 ring-sky-200", ASSESSMENT: "bg-amber-50 text-amber-800 ring-amber-200",
  INTERVIEW: "bg-indigo-50 text-indigo-700 ring-indigo-200", OFFER: "bg-emerald-50 text-emerald-700 ring-emerald-200", OFFERED: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 ring-rose-200", WITHDRAWN: "bg-slate-100 text-slate-600 ring-slate-200",
  ENQUIRY: "bg-cyan-50 text-cyan-700 ring-cyan-200", REFERRAL: "bg-fuchsia-50 text-fuchsia-700 ring-fuchsia-200",
};
const sourceLabels: Record<Source, string> = { KAIROS_PORTAL: "Kairos Jobs", STUDENT_MANUAL: "Added by student", FACULTY_SHARED: "Mentor shared" };
const dateText = (value?: string | null) => value ? new Date(value.slice(0, 10) + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "Not submitted";

function TrackerForm({ initial, onCancel, onSave, saving }: { initial: FormValues; onCancel: () => void; onSave: (values: FormValues) => void; saving: boolean }) {
  const [values, setValues] = useState(initial);
  const update = (key: keyof FormValues, value: string) => setValues((current) => ({ ...current, [key]: value }));
  const submit = (event: FormEvent) => { event.preventDefault(); onSave(values); };
  return <form onSubmit={submit} className="space-y-4">
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="text-sm font-semibold text-zinc-800">Organization *<Input required maxLength={255} className="mt-1" value={values.organization} onChange={(e) => update("organization", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800">Role / opportunity *<Input required maxLength={255} className="mt-1" value={values.role_title} onChange={(e) => update("role_title", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800">Location<Input className="mt-1" value={values.location} onChange={(e) => update("location", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800">Application date<Input type="date" className="mt-1" value={values.application_date} onChange={(e) => update("application_date", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800">Application channel<Input placeholder="Company portal, email, referral…" className="mt-1" value={values.application_channel} onChange={(e) => update("application_channel", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800">Reference / job ID<Input className="mt-1" value={values.reference_id} onChange={(e) => update("reference_id", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800 sm:col-span-2">Application URL<Input type="url" placeholder="https://" className="mt-1" value={values.application_url} onChange={(e) => update("application_url", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800">Status<select className="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" value={values.status} onChange={(e) => update("status", e.target.value)}>{(values.status === "SHARED" ? ["SHARED","PLANNED","APPLIED","ASSESSMENT","INTERVIEW","OFFER","REJECTED","WITHDRAWN","ENQUIRY","REFERRAL"] : ["PLANNED","APPLIED","ASSESSMENT","INTERVIEW","OFFER","REJECTED","WITHDRAWN","ENQUIRY","REFERRAL"] as Status[]).map((status) => <option key={status} value={status}>{statusLabels[status as Status]}</option>)}</select></label>
      <label className="text-sm font-semibold text-zinc-800">Latest update / outcome<Input className="mt-1" value={values.latest_update} onChange={(e) => update("latest_update", e.target.value)} /></label>
      <label className="text-sm font-semibold text-zinc-800 sm:col-span-2">Notes<textarea rows={3} className="mt-1 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" value={values.notes} onChange={(e) => update("notes", e.target.value)} /></label>
    </div>
    <div className="flex justify-end gap-2"><Button type="button" variant="outline" onClick={onCancel}>Cancel</Button><Button disabled={saving} type="submit">{saving ? "Saving…" : "Save application"}</Button></div>
  </form>;
}

export default function ApplicationTrackerPage() {
  const { account } = useAuth();
  const isFaculty = account?.roles?.some((role) => role.toUpperCase() === "FACULTY") ?? false;
  const [items, setItems] = useState<RecordItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("ALL");
  const [selectedStudent, setSelectedStudent] = useState("");
  const [students, setStudents] = useState<Student[]>([]);
  const [showForm, setShowForm] = useState(false);\n  const [selectedDetails, setSelectedDetails] = useState<RecordItem | null>(null);
  const [editing, setEditing] = useState<RecordItem | null>(null);
  const [formValues, setFormValues] = useState<FormValues>(blank);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      if (isFaculty) {
        const result = await apiRequest<{ items: RecordItem[]; students: Student[] }>("/modules/applications/tracker/mentor/students");
        setItems(result.items);
        setStudents(result.students || []);
      } else {
        const result = await apiRequest<{ items: RecordItem[] }>("/modules/applications/tracker/me");
        setItems(result.items);
      }
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not load applications. Please try again."); }
    finally { setLoading(false); }
  }, [isFaculty]);
  useEffect(() => { void load(); }, [load]);

  const filtered = useMemo(() => items.filter((item) => {
    const matchesQuery = [item.organization, item.role_title, item.location, item.reference_id, item.student?.name].some((value) => value?.toLowerCase().includes(query.toLowerCase()));
    const matchesFilter = filter === "ALL" || (filter === "ACTIVE" ? !["OFFER","REJECTED","WITHDRAWN"].includes(item.status) : filter === "PORTAL" ? item.source_type === "KAIROS_PORTAL" : filter === "MANUAL" ? item.source_type === "STUDENT_MANUAL" : filter === "SHARED" ? item.source_type === "FACULTY_SHARED" : filter === "OFFER" ? ["OFFER", "OFFERED"].includes(item.status) : item.status === filter);
    return matchesQuery && matchesFilter && (!isFaculty || !selectedStudent || String(item.student?.id) === selectedStudent);
  }), [items, query, filter, isFaculty, selectedStudent]);
  const counts = useMemo(() => ({
    total: items.length, active: items.filter((x) => !["OFFER","REJECTED","WITHDRAWN"].includes(x.status)).length,
    interviews: items.filter((x) => x.status === "INTERVIEW" || x.status === "ASSESSMENT").length,
    offers: items.filter((x) => x.status === "OFFER" || x.status === "OFFERED").length,
  }), [items]);

  const openNew = () => { setEditing(null); setFormValues(blank); setShowForm(true); };
  const openEdit = (item: RecordItem) => {
    if (item.source_type === "KAIROS_PORTAL" || isFaculty) return;
    setEditing(item);
    setFormValues({ organization: item.organization, role_title: item.role_title, location: item.location || "", application_url: item.application_url || "", reference_id: item.reference_id || "", application_channel: item.application_channel || "", application_date: item.application_date || "", status: item.status, latest_update: item.latest_update || "", notes: item.notes || "" });
    setShowForm(true);
  };
  const save = async (values: FormValues) => {
    setSaving(true); setNotice("");
    const payload = { ...values, location: values.location || null, application_url: values.application_url || null, reference_id: values.reference_id || null, application_channel: values.application_channel || null, application_date: values.application_date || null, latest_update: values.latest_update || null, notes: values.notes || null };
    try {
      if (isFaculty) {
        await apiRequest("/modules/applications/tracker/mentor/share?student_profile_id=" + encodeURIComponent(selectedStudent), { method: "POST", body: JSON.stringify(payload) });
        setNotice("Opportunity shared with the selected assigned student.");
      } else if (editing) {
        await apiRequest("/modules/applications/tracker/me/" + encodeURIComponent(editing.id), { method: "PATCH", body: JSON.stringify(payload) });
        setNotice("Application updated.");
      } else {
        await apiRequest("/modules/applications/tracker/me", { method: "POST", body: JSON.stringify(payload) });
        setNotice("Application added to your tracker.");
      }
      setShowForm(false); setEditing(null); await load();
    } catch (cause) { setError(cause instanceof ApiError ? cause.message : "Could not save this record."); }
    finally { setSaving(false); }
  };

  return <div className="mx-auto w-full max-w-7xl space-y-6 px-1 pb-10 text-zinc-900">
    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700"><BriefcaseBusiness className="size-4" /> Career workspace</div><h1 className="text-3xl font-semibold tracking-[-0.05em] text-zinc-900 sm:text-4xl">{isFaculty ? "Student Applications" : "My Applications"}</h1><p className="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">{isFaculty ? "Follow application progress for students currently assigned to you as their faculty mentor." : "Keep every opportunity in one place, whether you applied through Kairos or elsewhere."}</p></div>
      {!isFaculty && <Button onClick={openNew}><Plus className="mr-1 size-4" /> Add application</Button>}
      {isFaculty && <Button onClick={() => { setEditing(null); setFormValues({ ...blank, status: "SHARED", application_date: "" }); setShowForm(true); }} disabled={!students.length}><Share2 className="mr-1 size-4" /> Share opportunity</Button>}
    </div>
    {notice && <div role="status" className="rounded-2xl border border-emerald-200/80 bg-emerald-50/90 px-4 py-3 text-sm text-emerald-800"><Check className="mr-2 inline size-4" />{notice}</div>}
    {error && <div role="alert" className="rounded-2xl border border-rose-200/80 bg-rose-50/90 px-4 py-3 text-sm text-rose-800">{error}</div>}
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {[{ label: "Total records", value: counts.total, icon: FileText }, { label: "Active", value: counts.active, icon: BriefcaseBusiness }, { label: "Assessments & interviews", value: counts.interviews, icon: CalendarDays }, { label: "Offers", value: counts.offers, icon: Check }].map((stat) => <Card key={stat.label} className="kairos-glass rounded-[1.5rem] border-white/90 bg-white/75 shadow-[0_16px_36px_-10px_rgba(24,24,27,0.07)]"><CardContent className="flex items-center justify-between p-4"><div><p className="text-xs font-medium text-zinc-500">{stat.label}</p><p className="mt-1 text-3xl font-semibold tracking-tight text-zinc-900 tabular-nums">{stat.value}</p></div><div className="rounded-xl bg-emerald-50 p-3"><stat.icon className="size-5 text-zinc-500" /></div></CardContent></Card>)}
    </div>
    <Card className="kairos-glass rounded-[1.5rem] border-white/90 bg-white/75 shadow-[0_16px_36px_-10px_rgba(24,24,27,0.07)]">
      <CardHeader className="gap-3 pb-3"><div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"><CardTitle className="text-base">Application register</CardTitle><div className="flex flex-wrap items-center gap-2"><div className="relative min-w-52 flex-1"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search applications" placeholder="Search organization or role" className="pl-9" value={query} onChange={(e) => setQuery(e.target.value)} /></div>{isFaculty && <select aria-label="Filter student" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={selectedStudent} onChange={(e) => setSelectedStudent(e.target.value)}><option value="">All assigned students</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name}</option>)}</select>}<select aria-label="Filter applications" className="h-9 rounded-md border border-input bg-background px-2 text-sm" value={filter} onChange={(e) => setFilter(e.target.value)}><option value="ALL">All records</option><option value="ACTIVE">Active</option><option value="PORTAL">Kairos Jobs</option><option value="MANUAL">Student added</option><option value="SHARED">Mentor shared</option><option value="APPLIED">Applied</option><option value="ASSESSMENT">Assessment</option><option value="INTERVIEW">Interview</option><option value="OFFER">Offer</option><option value="REJECTED">Rejected</option></select></div></div></CardHeader>
      <CardContent className="p-0">
        {loading ? <div className="space-y-3 p-5">{[1,2,3].map((n) => <div key={n} className="h-16 animate-pulse rounded-lg bg-muted" />)}</div> : filtered.length ? <div className="overflow-x-auto"><table className="w-full min-w-[920px] text-left text-sm"><thead className="border-y bg-white/70 text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="px-5 py-3 font-medium">Organization / role</th>{isFaculty && <th className="px-4 py-3 font-medium">Student</th>}<th className="px-4 py-3 font-medium">Date</th><th className="px-4 py-3 font-medium">Source</th><th className="px-4 py-3 font-medium">Status</th><th className="px-4 py-3 font-medium">Latest update</th><th className="px-5 py-3 font-medium">Details</th></tr></thead><tbody className="divide-y divide-zinc-200/70">{filtered.map((item) => <tr key={item.source_type + item.id} className="align-top hover:bg-emerald-50/40"><td className="px-5 py-4"><p className="font-semibold text-zinc-900">{item.organization}</p><p className="mt-0.5 text-muted-foreground">{item.role_title}</p><div className="mt-1 flex flex-wrap gap-2 text-xs text-muted-foreground">{item.location && <span>{item.location}</span>}{item.reference_id && <span>Ref: {item.reference_id}</span>}</div></td>{isFaculty && <td className="px-4 py-4"><p className="font-medium">{item.student?.name || "Assigned student"}</p><p className="text-xs text-muted-foreground">{item.student?.enrollment_number}</p></td>}<td className="whitespace-nowrap px-4 py-4 text-muted-foreground">{dateText(item.application_date)}</td><td className="px-4 py-4"><Badge variant="outline" className="whitespace-nowrap font-normal">{sourceLabels[item.source_type]}</Badge><p className="mt-1 text-xs text-muted-foreground">{item.application_channel || ""}</p></td><td className="px-4 py-4"><span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ring-1 ring-inset ${statusTone[item.status]}`}>{statusLabels[item.status]}</span></td><td className="max-w-52 px-4 py-4 text-muted-foreground">{item.latest_update || "No update recorded"}</td><td className="px-5 py-4"><div className="flex items-center gap-2"><Button size="sm" variant="outline" onClick={() => setSelectedDetails(item)}>Details</Button>{item.application_url && <a href={item.application_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">Open <ExternalLink className="size-3" /></a>}{!isFaculty && item.source_type !== "KAIROS_PORTAL" && <Button size="sm" variant="outline" onClick={() => openEdit(item)}>Edit</Button>}</div>{item.source_type === "FACULTY_SHARED" && <p className="mt-1 text-xs text-violet-700">Awaiting student action</p>}</td></tr>)}</tbody></table></div> : <div className="px-5 py-14 text-center"><div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-muted"><Users className="size-6 text-muted-foreground" /></div><h3 className="mt-3 font-semibold">{items.length ? "No matching applications" : isFaculty ? "No assigned-student applications yet" : "Your tracker is ready"}</h3><p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">{items.length ? "Try a different search or filter." : isFaculty ? "Applications from students assigned to you will appear here. You can share an opportunity with an assigned student." : "Applications submitted through Kairos appear automatically. Add external applications to keep your whole search in one place."}</p>{!isFaculty && !items.length && <Button className="mt-4" onClick={openNew}><Plus className="mr-1 size-4" /> Add your first application</Button>}</div>}
        <div className="flex items-center justify-between border-t px-5 py-3 text-xs text-muted-foreground"><span>Showing {filtered.length} of {items.length} records</span><span>Visibility is limited to the student and their assigned faculty mentor.</span></div>
      </CardContent>
    </Card>
    {selectedDetails && <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/20 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelectedDetails(null); }}><section role="dialog" aria-modal="true" aria-labelledby="application-details-title" className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-[2rem] border border-white/90 bg-white/95 p-6 text-zinc-900 shadow-[0_30px_90px_rgba(24,24,27,0.18)] backdrop-blur-2xl"><div className="flex items-start justify-between gap-4"><div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-emerald-700">APPLICATION DETAILS</p><h2 id="application-details-title" className="mt-2 text-2xl font-semibold tracking-[-0.04em] text-zinc-900">{selectedDetails.organization}</h2><p className="mt-1 text-sm text-zinc-600">{selectedDetails.role_title}</p></div><button type="button" aria-label="Close details" onClick={() => setSelectedDetails(null)} className="rounded-full border border-zinc-200 p-2 text-zinc-500 hover:bg-zinc-50"><X className="size-4" /></button></div><div className="mt-5 flex flex-wrap gap-2"><span className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${statusTone[selectedDetails.status]}`}>{statusLabels[selectedDetails.status]}</span><Badge variant="outline">{sourceLabels[selectedDetails.source_type]}</Badge></div><dl className="mt-5 grid gap-4 rounded-2xl border border-zinc-200/70 bg-white/80 p-4 sm:grid-cols-2">{[{label:"Application date",value:dateText(selectedDetails.application_date)},{label:"Location",value:selectedDetails.location || "Not provided"},{label:"Application channel",value:selectedDetails.application_channel || "Not provided"},{label:"Reference / job ID",value:selectedDetails.reference_id || "Not provided"},{label:"Latest update",value:selectedDetails.latest_update || "No update recorded"}].map((field) => <div key={field.label}><dt className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">{field.label}</dt><dd className="mt-1 break-words text-sm font-medium text-zinc-800">{field.value}</dd></div>)}</dl>{selectedDetails.application_url && <a href={selectedDetails.application_url} target="_blank" rel="noopener noreferrer" className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-emerald-700 hover:text-emerald-800">Open application link <ExternalLink className="size-4" /></a>}<div className="mt-4 rounded-2xl border border-zinc-200/70 bg-white/80 p-4"><p className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">NOTES</p><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-zinc-700">{selectedDetails.notes || "No notes added yet."}</p></div><div className="mt-5 flex justify-end gap-2">{!isFaculty && selectedDetails.source_type !== "KAIROS_PORTAL" && <Button variant="outline" onClick={() => { const current = selectedDetails; setSelectedDetails(null); openEdit(current); }}>Edit application</Button>}<Button onClick={() => setSelectedDetails(null)}>Done</Button></div></section></div>}
    {showForm && <div className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/20 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowForm(false); }}><div role="dialog" aria-modal="true" aria-labelledby="tracker-form-title" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-[2rem] border border-white/90 bg-white/95 p-5 text-zinc-900 shadow-[0_30px_90px_rgba(24,24,27,0.18)] backdrop-blur-2xl sm:p-7"><div className="mb-4"><h2 id="tracker-form-title" className="text-lg font-semibold">{isFaculty ? "Share an opportunity" : editing ? "Edit application" : "Add an application"}</h2><p className="mt-1 text-sm text-muted-foreground">{isFaculty ? "Share an opportunity with one of your currently assigned students. It will not be counted as an application yet." : "Record the application details and keep the latest outcome up to date."}</p></div>{isFaculty && <label className="mb-4 block text-sm font-medium">Assigned student<select required className="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-emerald-400 focus:ring-2 focus:ring-emerald-100" value={selectedStudent} onChange={(e) => setSelectedStudent(e.target.value)}><option value="">Choose a student</option>{students.map((student) => <option key={student.id} value={student.id}>{student.name} · {student.enrollment_number}</option>)}</select></label>}<TrackerForm initial={formValues} onCancel={() => setShowForm(false)} saving={saving} onSave={(values) => { if (isFaculty && !selectedStudent) { setError("Choose an assigned student first."); return; } void save(values); }} /></div></div>}
  </div>;
}
