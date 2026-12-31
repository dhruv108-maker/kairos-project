import { useEffect, useMemo, useState } from "react";
import { Check, CircleAlert, Eye, EyeOff, Moon, Palette, RotateCcw, ShieldCheck, Sun, UserRound, BellRing, LockKeyhole } from "lucide-react";
import { apiRequest } from "@/api/kairos-client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/context/auth/AuthContext";
import {
  DEFAULT_WORKSPACE_APPEARANCE,
  useWorkspaceAppearance,
  type WorkspaceAppearance,
  type WorkspaceAccent,
  type WorkspaceFontSize,
  type WorkspaceWallpaper,
} from "@/context/WorkspaceAppearanceContext";

type SettingsPayload = {
  account: { id: string; full_name: string; email: string; phone: string | null; avatar_url: string | null; timezone: string; roles: string[]; identity_verified: boolean; email_verified: boolean; last_login_at: string | null };
  student: null | { student_number: string | null; bio: string | null; linkedin_url: string | null; github_url: string | null; portfolio_url: string | null; skills: string[] };
  faculty_mentor: null | { designation: string | null; specialization: string | null; office_hours: string | null };
  institution_membership: null | { institution_id: string; institution_name: string; role: string; status: string };
  preferences: WorkspaceAppearance & { notifications: Record<string, boolean> };
};
type ProfileForm = { full_name: string; phone: string; timezone: string; bio: string; linkedin_url: string; github_url: string; portfolio_url: string; skills: string; designation: string; specialization: string; office_hours: string };
type TabKey = "appearance" | "profile" | "notifications" | "security";

const accentOptions: Array<{ value: WorkspaceAccent; label: string; color: string }> = [
  { value: "emerald", label: "Emerald Sage", color: "#047857" },
  { value: "cobalt", label: "Cobalt Sky", color: "#2563EB" },
  { value: "amber", label: "Warm Amber", color: "#B45309" },
  { value: "violet", label: "Royal Violet", color: "#7C3AED" },
  { value: "coral", label: "Rose Coral", color: "#E11D48" },
];
const wallpapers: Array<{ value: WorkspaceWallpaper; label: string; light: string; dark: string }> = [
  { value: "botanical-mist", label: "Botanical Mist", light: "linear-gradient(135deg,#D1FAE5,#F8FAFC,#DBEAFE)", dark: 'url("https://images.unsplash.com/photo-1506744038136-46273834b3fb?auto=format&fit=crop&w=2400&q=85")' },
  { value: "alpine-dawn-dusk", label: "Alpine Dawn / Dusk", light: "linear-gradient(135deg,#BAE6FD,#F8FAFC,#FED7AA)", dark: 'url("https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=2400&q=85")' },
  { value: "minimal-studio-mesh", label: "Minimal Studio Mesh", light: "linear-gradient(135deg,#E2E8F0,#F8FAFC,#DDD6FE)", dark: 'url("https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=2400&q=85")' },
  { value: "misty-pine-ridge", label: "Misty Pine Ridge", light: "linear-gradient(135deg,#D1FAE5,#F8FAFC,#DBEAFE)", dark: 'url("https://images.unsplash.com/photo-1511497584788-876760111969?auto=format&fit=crop&w=2400&q=85")' },
  { value: "nocturnal-alpine-lake", label: "Nocturnal Alpine Lake", light: "linear-gradient(135deg,#BAE6FD,#F8FAFC,#FED7AA)", dark: 'url("https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=2400&q=85")' },
  { value: "twilight-valley", label: "Twilight Valley", light: "linear-gradient(135deg,#E2E8F0,#F8FAFC,#DDD6FE)", dark: 'url("https://images.unsplash.com/photo-1470770841072-f978cf4d019e?auto=format&fit=crop&w=2400&q=85")' },
];
const notificationOptions = [
  { key: "daily_log_reminders", title: "Daily log reminders", detail: "A gentle nudge when a work log is due." },
  { key: "weekly_feedback_alerts", title: "Weekly 3-way feedback", detail: "Student, faculty and industry review updates." },
  { key: "griffin_completion_alerts", title: "Griffin evaluation complete", detail: "Know when a report evaluation is ready." },
  { key: "external_application_deadlines", title: "External application deadlines", detail: "Reminders before tracked application deadlines." },
] as const;
const fontOptions: Array<{ value: WorkspaceFontSize; label: string; pixels: string }> = [
  { value: "compact", label: "Compact", pixels: "14px" },
  { value: "default", label: "Default", pixels: "16px" },
  { value: "comfortable", label: "Comfortable", pixels: "17.5px" },
  { value: "large", label: "Large", pixels: "19px" },
];
const zoomOptions = [85, 90, 100, 110, 120];

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return <div className="space-y-1.5"><Label>{label}</Label>{children}{hint && <p className="text-xs text-muted-foreground">{hint}</p>}</div>;
}

export default function SettingsPage() {
  const { account } = useAuth();
  const { appearance, setAppearance, replaceAppearance, resetAppearance } = useWorkspaceAppearance();
  const [tab, setTab] = useState<TabKey>("appearance");
  const [server, setServer] = useState<SettingsPayload | null>(null);
  const [savedAppearance, setSavedAppearance] = useState<WorkspaceAppearance>(DEFAULT_WORKSPACE_APPEARANCE);
  const [notifications, setNotifications] = useState<Record<string, boolean>>({});
  const [profile, setProfile] = useState<ProfileForm>({
    full_name: account?.full_name ?? "", phone: "", timezone: "Asia/Kolkata", bio: "",
    linkedin_url: "", github_url: "", portfolio_url: "", skills: "", designation: "", specialization: "", office_hours: "",
  });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [password, setPassword] = useState({ current_password: "", new_password: "", confirm: "" });
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    let active = true;
    apiRequest<SettingsPayload>("/settings/me")
      .then(data => {
        if (!active) return;
        setServer(data);
        const nextAppearance = { ...DEFAULT_WORKSPACE_APPEARANCE, ...data.preferences };
        replaceAppearance(nextAppearance);
        setSavedAppearance(nextAppearance);
        setNotifications(data.preferences.notifications ?? {});
        setProfile({
          full_name: data.account.full_name ?? "",
          phone: data.account.phone ?? "",
          timezone: data.account.timezone ?? "Asia/Kolkata",
          bio: data.student?.bio ?? "",
          linkedin_url: data.student?.linkedin_url ?? "",
          github_url: data.student?.github_url ?? "",
          portfolio_url: data.student?.portfolio_url ?? "",
          skills: data.student?.skills?.join(", ") ?? "",
          designation: data.faculty_mentor?.designation ?? "",
          specialization: data.faculty_mentor?.specialization ?? "",
          office_hours: data.faculty_mentor?.office_hours ?? "",
        });
      })
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Settings could not be loaded."))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [account?.id, replaceAppearance]);

  const isStudent = Boolean(server?.student) || server?.account.roles.some(role => role.toUpperCase() === "STUDENT");
  const isFaculty = Boolean(server?.faculty_mentor) || server?.account.roles.some(role => ["FACULTY", "FACULTY_MENTOR"].includes(role.toUpperCase()));
  const appearanceDirty = useMemo(() => JSON.stringify(appearance) !== JSON.stringify(savedAppearance), [appearance, savedAppearance]);
  const notificationDirty = useMemo(() => JSON.stringify(notifications) !== JSON.stringify(server?.preferences.notifications ?? {}), [notifications, server]);
  const zoom = (value: number) => setAppearance({ ui_zoom: value });
  const saveChanges = async () => {
    setSaving(true); setError(""); setNotice("");
    try {
      const response = await apiRequest<{ preferences: WorkspaceAppearance; updated_at: string }>("/settings/me/preferences", {
        method: "PATCH",
        body: JSON.stringify({ ...appearance, notifications }),
      });
      const confirmed = { ...DEFAULT_WORKSPACE_APPEARANCE, ...response.preferences };
      replaceAppearance(confirmed);
      setSavedAppearance(confirmed);
      setServer(current => current ? { ...current, preferences: { ...confirmed, notifications } } : current);
      setNotice("Workspace preferences saved to your account.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Preferences could not be saved.");
    } finally { setSaving(false); }
  };
  const saveProfile = async () => {
    setProfileSaving(true); setError(""); setNotice("");
    const body: Record<string, unknown> = {
      full_name: profile.full_name, phone: profile.phone || null, timezone: profile.timezone,
    };
    if (isStudent) Object.assign(body, {
      bio: profile.bio, linkedin_url: profile.linkedin_url || null, github_url: profile.github_url || null,
      portfolio_url: profile.portfolio_url || null, skills: profile.skills.split(",").map(item => item.trim()).filter(Boolean),
    });
    if (isFaculty) Object.assign(body, { designation: profile.designation, specialization: profile.specialization, office_hours: profile.office_hours });
    try {
      await apiRequest("/settings/me/profile", { method: "PATCH", body: JSON.stringify(body) });
      setNotice("Personal profile updated.");
      setServer(current => current ? { ...current, account: { ...current.account, full_name: profile.full_name, phone: profile.phone } } : current);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Profile could not be updated.");
    } finally { setProfileSaving(false); }
  };
  const savePassword = async () => {
    setError(""); setNotice("");
    if (password.new_password !== password.confirm) { setError("New password and confirmation do not match."); return; }
    if (password.new_password.length < 12) { setError("Use at least 12 characters for your new password."); return; }
    setPasswordSaving(true);
    try {
      await apiRequest("/settings/me/password", { method: "POST", body: JSON.stringify({ current_password: password.current_password, new_password: password.new_password }) });
      setPassword({ current_password: "", new_password: "", confirm: "" });
      setNotice("Password updated. Other active sessions have been revoked.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Password could not be changed.");
    } finally { setPasswordSaving(false); }
  };
  const reset = () => {
    resetAppearance();
    setNotifications({ daily_log_reminders: true, weekly_feedback_alerts: true, griffin_completion_alerts: true, external_application_deadlines: true });
    setNotice("Default appearance restored locally. Save Changes to sync it to your account.");
  };

  if (loading) return <main className="mx-auto max-w-6xl p-6"><div className="liquid-glass-card h-64 animate-pulse" /></main>;

  return (
    <main className="mx-auto w-full max-w-6xl space-y-5 px-3 py-5 sm:px-5" data-testid="settings-studio">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[.16em] text-muted-foreground"><Palette className="size-4" /> Workspace control room</p><h1 className="mt-2 text-3xl font-semibold tracking-tight">Settings Studio</h1><p className="mt-1 text-sm text-muted-foreground">Tune your workspace, profile and focus environment.</p></div>
        <Badge variant="secondary" className="rounded-full px-3 py-1.5">Saved per account</Badge>
      </header>
      {error && <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50/90 p-3 text-sm text-rose-900"><CircleAlert className="mr-2 inline size-4" />{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-300 bg-emerald-50/90 p-3 text-sm text-emerald-900"><Check className="mr-2 inline size-4" />{notice}</div>}

      <nav aria-label="Settings sections" className="liquid-glass-highlight flex flex-wrap gap-1 rounded-2xl p-1.5">
        {([
          ["appearance", "Appearance", Palette], ["profile", "Profile", UserRound],
          ["notifications", "Notifications", BellRing], ["security", "Account & Security", LockKeyhole],
        ] as const).map(([key, label, Icon]) => <button key={key} type="button" onClick={() => setTab(key)} aria-current={tab === key ? "page" : undefined} className={"flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition-colors "+(tab === key ? "bg-white/90 text-slate-900 shadow-sm" : "text-slate-600 hover:bg-white/50")}><Icon className="size-4"/>{label}</button>)}
      </nav>

      {tab === "appearance" && <section className="space-y-5" aria-label="Appearance and display">
        <div className="grid gap-5 lg:grid-cols-2">
          <article className="liquid-glass-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">01 · Light / dark glass</p><h2 className="mt-1 text-lg font-semibold">Theme mode</h2>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {([{value:"light",label:"Light Daylight Glass",Icon:Sun,swatch:"linear-gradient(135deg,#D1FAE5,#F8FAFC,#DBEAFE)"},{value:"dark",label:"Dark Twilight Glass",Icon:Moon,swatch:"linear-gradient(135deg,#064E3B,#0F172A,#312E81)"}] as const).map(option=><button key={option.value} type="button" aria-pressed={appearance.theme===option.value} onClick={()=>setAppearance({theme:option.value})} className={"rounded-2xl border p-3 text-left "+(appearance.theme===option.value?"border-[var(--accent-primary)] ring-2 ring-[var(--accent-soft)]":"border-white/70")}><span className="block h-20 rounded-xl" style={{background:option.swatch}}/><span className="mt-3 flex items-center gap-2 text-sm font-semibold"><option.Icon className="size-4"/>{option.label}</span><span className="mt-1 block text-xs text-muted-foreground">{option.value==="light"?"Bright, botanical and crisp":"Nocturnal emerald-indigo glass"}</span></button>)}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2"><span className="text-xs text-muted-foreground">System Auto</span><Switch checked={appearance.theme==="system"} onCheckedChange={checked=>setAppearance({theme:checked?"system":"light"})} aria-label="System Auto theme"/></div>
          </article>
          <article className="liquid-glass-card p-5">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">02 · Layer zero</p><h2 className="mt-1 text-lg font-semibold">Background wallpaper</h2>
            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">{wallpapers.map(wallpaper=><button key={wallpaper.value} type="button" aria-pressed={appearance.wallpaper===wallpaper.value} onClick={()=>setAppearance({wallpaper:wallpaper.value})} className={"rounded-xl border p-2 text-left "+(appearance.wallpaper===wallpaper.value?"border-[var(--accent-primary)] ring-2 ring-[var(--accent-soft)]":"border-white/70")}><span className="block h-16 rounded-lg" style={appearance.theme==="dark"?{backgroundImage:wallpaper.dark,backgroundSize:"cover",backgroundPosition:"center"}:{background:wallpaper.light}}/><span className="mt-2 block text-[11px] font-semibold">{wallpaper.label}</span></button>)}</div>
          </article>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <article className="liquid-glass-card p-5"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">03 · Accent palette</p><h2 className="mt-1 text-lg font-semibold">Workspace accent</h2><div className="mt-4 grid grid-cols-5 gap-2">{accentOptions.map(option=><button key={option.value} type="button" aria-label={option.label} aria-pressed={appearance.accent_color===option.value} onClick={()=>setAppearance({accent_color:option.value})} className={"flex flex-col items-center gap-2 rounded-xl border p-2 "+(appearance.accent_color===option.value?"border-[var(--accent-primary)] bg-[var(--accent-soft)]":"border-transparent")}><span className="size-8 rounded-full shadow-sm" style={{background:option.color}}/><span className="text-[10px] font-medium">{option.label.split(" ")[0]}</span></button>)}</div><div className="mt-4 flex items-center gap-3"><button className="rounded-xl bg-[var(--accent-primary)] px-4 py-2 text-sm font-semibold text-white">Primary action</button><span className="rounded-full border border-[var(--accent-border)] bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold">Accent preview</span></div></article>
          <article className="liquid-glass-card p-5"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">04 · Readability</p><h2 className="mt-1 text-lg font-semibold">Font size</h2><div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">{fontOptions.map(option=><button key={option.value} type="button" aria-pressed={appearance.font_size===option.value} onClick={()=>setAppearance({font_size:option.value})} className={"rounded-xl border px-2 py-3 text-center "+(appearance.font_size===option.value?"border-[var(--accent-primary)] bg-[var(--accent-soft)]":"border-white/70")}><span className="block text-sm font-semibold">{option.label}</span><span className="mt-1 block text-[10px] text-muted-foreground">{option.pixels}</span></button>)}</div><p className="mt-4 text-sm text-muted-foreground">The quick brown fox jumps over the lazy dog.</p><p className="mt-1 text-2xl font-semibold tabular-nums">₹ 1,24,500</p></article>
        </div>
        <div className="grid gap-5 lg:grid-cols-2">
          <article className="liquid-glass-card p-5"><div className="flex items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">05 · Interface density</p><h2 className="mt-1 text-lg font-semibold">UI zoom</h2></div><Badge>{appearance.ui_zoom}%</Badge></div><input aria-label="UI zoom" type="range" min="85" max="120" step="5" value={appearance.ui_zoom} onChange={event=>zoom(Number(event.target.value))} className="mt-5 w-full accent-[var(--accent-primary)]"/><div className="mt-2 flex justify-between text-xs text-muted-foreground"><span>85%</span><span>100%</span><span>120%</span></div><div className="mt-4 flex flex-wrap gap-2">{zoomOptions.map(value=><button key={value} type="button" aria-pressed={appearance.ui_zoom===value} onClick={()=>zoom(value)} className={"rounded-lg border px-3 py-1.5 text-xs font-semibold "+(appearance.ui_zoom===value?"border-[var(--accent-primary)] bg-[var(--accent-soft)]":"border-white/70")}>{value}%</button>)}</div></article>
          <article className="liquid-glass-card p-5"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">06 · Material and motion</p><h2 className="mt-1 text-lg font-semibold">Glass frost</h2><div className="mt-4 grid grid-cols-3 gap-2">{([{value:"airy-clear",label:"Airy Clear",detail:"18px blur"},{value:"balanced-milky",label:"Balanced",detail:"30px blur"},{value:"high-contrast",label:"High Contrast",detail:"40px blur"}] as const).map(option=><button key={option.value} type="button" aria-pressed={appearance.glass_frost===option.value} onClick={()=>setAppearance({glass_frost:option.value})} className={"rounded-xl border p-3 text-left "+(appearance.glass_frost===option.value?"border-[var(--accent-primary)] bg-[var(--accent-soft)]":"border-white/70")}><span className="block text-xs font-semibold">{option.label}</span><span className="mt-1 block text-[10px] text-muted-foreground">{option.detail}</span></button>)}</div><div className="mt-4 border-t border-white/50 pt-4">
            <p className="text-sm font-semibold">Glass Performance Mode</p>
            <p className="mt-1 text-xs text-muted-foreground">Use full optical refraction or a lighter alpha-glass surface for battery-sensitive devices.</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {([{value:"standard",label:"Standard Liquid Glass",detail:"14px single-pass blur"},{value:"lite",label:"Ultra-Light / Battery Saver",detail:"No backdrop filtering"}] as const).map(option=><button key={option.value} type="button" aria-pressed={appearance.glass_performance===option.value} onClick={()=>setAppearance({glass_performance:option.value})} className={"rounded-xl border p-3 text-left transition-[transform,opacity,border-color] duration-150 ease-out "+(appearance.glass_performance===option.value?"border-[var(--accent-primary)] bg-[var(--accent-soft)]":"border-white/70")}><span className="block text-xs font-semibold">{option.label}</span><span className="mt-1 block text-[10px] text-muted-foreground">{option.detail}</span></button>)}
            </div>
          </div>
          <div className="mt-4 flex items-center justify-between gap-3"><div><p className="text-sm font-medium">Reduce motion</p><p className="text-xs text-muted-foreground">Minimize transitions and animation.</p></div><Switch checked={appearance.reduce_motion} onCheckedChange={checked=>setAppearance({reduce_motion:checked})} aria-label="Reduce motion"/></div></article>
        </div>
      </section>}

      {tab === "profile" && <section className="grid gap-5 lg:grid-cols-[1fr_300px]" aria-label="Personal and academic profile">
        <article className="liquid-glass-card space-y-4 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Personal information</p><h2 className="mt-1 text-lg font-semibold">Your profile</h2></div><div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name"><Input value={profile.full_name} onChange={event=>setProfile({...profile,full_name:event.target.value})}/></Field>
          <Field label="Phone"><Input value={profile.phone} onChange={event=>setProfile({...profile,phone:event.target.value})}/></Field>
          <Field label="Timezone"><Input value={profile.timezone} onChange={event=>setProfile({...profile,timezone:event.target.value})} placeholder="Asia/Kolkata"/></Field>
          {isStudent&&<Field label="Student number" hint="Verified academic identifier. Contact your institution to correct it."><Input value={server?.student?.student_number??""} disabled readOnly/></Field>}
        </div>
        {isStudent&&<><Field label="Bio"><Textarea rows={4} value={profile.bio} onChange={event=>setProfile({...profile,bio:event.target.value})}/></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="LinkedIn URL"><Input value={profile.linkedin_url} onChange={event=>setProfile({...profile,linkedin_url:event.target.value})}/></Field><Field label="GitHub URL"><Input value={profile.github_url} onChange={event=>setProfile({...profile,github_url:event.target.value})}/></Field><Field label="Portfolio URL"><Input value={profile.portfolio_url} onChange={event=>setProfile({...profile,portfolio_url:event.target.value})}/></Field><Field label="Skills (comma separated)"><Input value={profile.skills} onChange={event=>setProfile({...profile,skills:event.target.value})}/></Field></div></>}
        {isFaculty&&<div className="grid gap-4 sm:grid-cols-2"><Field label="Designation"><Input value={profile.designation} onChange={event=>setProfile({...profile,designation:event.target.value})}/></Field><Field label="Specialization"><Input value={profile.specialization} onChange={event=>setProfile({...profile,specialization:event.target.value})}/></Field><Field label="Office hours"><Input value={profile.office_hours} onChange={event=>setProfile({...profile,office_hours:event.target.value})} placeholder="Mon–Thu, 2:00–4:00 PM"/></Field></div>}
        <div className="flex justify-end"><Button onClick={()=>void saveProfile()} disabled={profileSaving}>{profileSaving?"Saving…":"Save Profile"}</Button></div></article>
        <aside className="liquid-glass-card h-fit space-y-4 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Verified identity</p><h2 className="mt-1 text-lg font-semibold">Account status</h2></div><div className="space-y-3 text-sm"><div className="flex items-center justify-between gap-2"><span>Email</span><Badge variant={server?.account.email_verified?"secondary":"outline"}>{server?.account.email_verified?"Verified":"Pending"}</Badge></div><div className="flex items-center justify-between gap-2"><span>Aadhaar</span><Badge variant={server?.account.identity_verified?"secondary":"outline"}>{server?.account.identity_verified?"Verified":"Not verified"}</Badge></div><div className="border-t border-white/60 pt-3"><p className="text-xs text-muted-foreground">Active institute</p><p className="mt-1 font-semibold">{server?.institution_membership?.institution_name??"No active membership"}</p><p className="text-xs text-muted-foreground">{server?.institution_membership?.role??"No institution role"}</p></div></div></aside>
      </section>}

      {tab === "notifications" && <section className="liquid-glass-card space-y-4 p-5" aria-label="Notifications and reminders"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Personal notification preferences</p><h2 className="mt-1 text-lg font-semibold">Stay in the loop</h2><p className="mt-1 text-sm text-muted-foreground">Choose which workspace reminders are enabled for your account.</p></div>{notificationOptions.map(option=><div key={option.key} className="flex items-center justify-between gap-4 border-b border-white/50 py-3 last:border-0"><div><p className="text-sm font-semibold">{option.title}</p><p className="mt-1 text-xs text-muted-foreground">{option.detail}</p></div><Switch checked={notifications[option.key] ?? true} onCheckedChange={checked=>setNotifications(current=>({...current,[option.key]:checked}))} aria-label={option.title}/></div>)}</section>}

      {tab === "security" && <section className="grid gap-5 lg:grid-cols-2" aria-label="Account and security"><article className="liquid-glass-card space-y-4 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Account protection</p><h2 className="mt-1 text-lg font-semibold">Change password</h2><p className="mt-1 text-xs text-muted-foreground">Use at least 12 characters. Updating your password revokes existing access tokens.</p></div><Field label="Current password"><Input type="password" autoComplete="current-password" value={password.current_password} onChange={event=>setPassword({...password,current_password:event.target.value})}/></Field><Field label="New password"><Input type={showPassword?"text":"password"} autoComplete="new-password" value={password.new_password} onChange={event=>setPassword({...password,new_password:event.target.value})}/></Field><div className="flex items-center justify-between text-xs text-muted-foreground"><span>Password length</span><span>{password.new_password.length}/12</span></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-[var(--accent-primary)] transition-all" style={{width:Math.min(100,password.new_password.length/12*100)+"%"}}/></div><Field label="Confirm new password"><Input type={showPassword?"text":"password"} autoComplete="new-password" value={password.confirm} onChange={event=>setPassword({...password,confirm:event.target.value})}/></Field><button type="button" onClick={()=>setShowPassword(value=>!value)} className="flex items-center gap-2 text-xs text-muted-foreground">{showPassword?<EyeOff className="size-4"/>:<Eye className="size-4"/>}{showPassword?"Hide passwords":"Show passwords"}</button><Button onClick={()=>void savePassword()} disabled={passwordSaving||!password.current_password||password.new_password.length<12||password.new_password!==password.confirm}>{passwordSaving?"Updating…":"Update Password"}</Button></article><aside className="liquid-glass-card h-fit space-y-4 p-5"><div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Session details</p><h2 className="mt-1 text-lg font-semibold">Your workspace access</h2></div><div className="flex items-center gap-3"><ShieldCheck className="size-8 text-[var(--accent-primary)]"/><div><p className="text-sm font-semibold">{server?.account.full_name}</p><p className="text-xs text-muted-foreground">{server?.account.email}</p></div></div><div className="border-t border-white/50 pt-3 text-xs text-muted-foreground"><p>Membership: {server?.institution_membership?.institution_name??"No active institute"}</p><p className="mt-1">Role: {server?.institution_membership?.role??server?.account.roles.join(", ")}</p><p className="mt-1">Last sign-in: {server?.account.last_login_at?new Date(server.account.last_login_at).toLocaleString():"Not available"}</p></div></aside></section>}

      <footer className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/70 bg-white/80 p-3 shadow-lg backdrop-blur-2xl"><div className="text-xs text-slate-600">{appearanceDirty||notificationDirty?"Unsaved workspace changes":"Your appearance previews instantly"}</div><div className="flex gap-2"><Button type="button" variant="outline" onClick={reset}><RotateCcw className="mr-2 size-4"/>Reset to Defaults</Button><Button type="button" onClick={()=>void saveChanges()} disabled={saving||(!appearanceDirty&&!notificationDirty)}>{saving?"Saving…":"Save Changes"}</Button></div></footer>
    </main>
  );
}
