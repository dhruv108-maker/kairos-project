import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Activity, ArrowUpRight, Award, BriefcaseBusiness, CalendarCheck,
  ChevronDown, Clock3, FileCheck2, GraduationCap, RefreshCw,
  ShieldCheck, Users
} from "lucide-react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ComposedChart, Line,
  ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine, Radar, RadarChart, PolarGrid, PolarAngleAxis, PolarRadiusAxis, Scatter, ScatterChart, ZAxis
} from "recharts";
import { apiRequest, getRoleDashboard, type KairosAccount } from "@/api/kairos-client";
import { useAuth } from "@/context/auth/AuthContext";
import { useWorkspaceAppearance } from "@/context/WorkspaceAppearanceContext";
import { LiquidGlassCard, LiquidGlassHighlight } from "@/components/ui/LiquidGlass";
import StudentProfilePopupModal from "@/views/faculty/StudentProfilePopupModal";
import { facultyDemoData, studentDemoData } from "@/data/dashboardDemoData";
import IndividualPerformanceChart, { type IndividualPerformanceData } from "@/views/dashboards/modern/IndividualPerformanceChart";
import CollectivePerformanceSection, { type CollectivePerformanceData } from "@/views/dashboards/modern/CollectivePerformanceSection";

type Role = "student" | "faculty" | "admin";
type JobRecommendation = {opportunity_id:string;title:string;company_name:string;location:string;workplace_mode:string;stipend_display:string;deadline_date:string|null;match_percentage:number;exact_matched_skills:Array<{required:string;matched_via:string;similarity:number;match_type:string}>;semantic_matched_skills:Array<{required:string;matched_via:string;similarity:number;match_type:string}>;missing_skills:string[];match_reason_summary:string};
type JobRecommendationResponse = {top_recommendations:JobRecommendation[];student_skill_count:number;ontology_expansions_applied:number};
type Row = {
  id: string | number;
  participation_id?: number;
  hours_worked?: number | string;
  hours_pct?: number | null;
  hours_logged?: number | string;
  company_name?: string | null;
  student_number?: string;
  student_self_rating?: number | null;
  industry_mentor_rating?: number | null;
  faculty_rating?: number | null;
  latest_griffin_score?: number | null;
  griffin_delta?: number | null;
  approved_logs_pct?: number | null;
  status_badge?: string;
  plain_reason?: string;
  next_recommended_action?: string;
  log_consistency_percent?: number;
  weekly_reviews_missing?: number;
  participation_title?: string;
  status?: string;
  created_at?: string | null;
  work_date?: string | null;
  log_date?: string | null;
  internship_status?: string;
  student_id?: number | string;
  total_score?: string | number;
  reviewer_type?: string;
  student_name?: string;
  log_completion_rate?: number;
  pending_weekly_feedback_count?: number;
  name?: string;
};
type ExternalAppSummary = { items:Array<{id:string;reminders:ReminderSummary[]}> };
type ReminderSummary = {id:string;title:string;remind_at:string;is_completed:boolean};
type ExternalReminderSummary = {items:ReminderSummary[];completed:ReminderSummary[]};
type FeedbackParticipation = { id: number; student_id: number; title: string; starts_on?: string | null; ends_on?: string | null; status?: string };
type FeedbackParticipationList = { items: FeedbackParticipation[]; reviewer_type: string };
type FacultyDashboardPayload = { kpis?: Summary; mentees?: Row[]; needs_faculty_action?: Array<{student_id:number;student_name:string;count:number}> };
type Summary = {
  portfolio?: { completeness?: { percentage?: number } };
  internships?: { applications?: number; placements?: number };
  active_mentorships?: number;
  active_mentees?: number;
  active_internships?: number;
  pending_weekly_reviews?: number;
  reports_ready_for_review?: number;
  latest_griffin_average?: number | null;
  students?: number;
  placements?: number;
  reports?: { completed_evaluations?: number };
  pending_mentorships?: number;
  griffin_evaluations?: number;
  blind_qa_pass_rate?: number | null;
  blind_qa_completed?: number;
  application_stage_counts?: Record<string, number>;
  activity_by_day?: Array<{date:string;applications:number;placements:number;griffin_evaluations:number;blind_qa_completions:number}>;
};
type Metric = { label: string; value: string; note: string; icon: typeof Activity; href: string };
type PerformanceResponse = IndividualPerformanceData & {
  collective?: CollectivePerformanceData;
  collective_benchmark?: CollectivePerformanceData["collective_weekly_trend"];
};

type Period = "30 days" | "6 months" | "12 months";
type Tab = "Action Required" | "Recent Reports & Griffin" | "3-Way Weekly Feedback";
type TrendPoint = { period: string; primary: number; secondary: number; dateKey: string };
type QueueItem = { title: string; detail: string; to: string; action: string };
type StudentDS = {
  overall_performance_index?: {score:number|null;tier:string;explanation:string};
  weekly_work_and_quality?: {items:Array<{week_label:string;week_start:string;hours_logged:number;target_hours:number|null;target_basis?:string;approved_logs:number;pending_logs:number;revision_logs:number;quality_pct:number|null}>;plain_summary:string;weekly_target_available:boolean};
  report_and_academic_growth?: Array<{stage:string;academic_score:number|null;report_quality:number|null;note:string}>;
  quality_dimensions?: Array<{dimension:string;score:number|null;cohort_avg:number|null;improvement_tip:string;source_rating?:number|null;source_cgpa?:number|null;evidence_skill_count?:number}>;
  hours_pace:{available:boolean;reason:string;activity_logs_per_week:number;avg_hours_per_week:number|null;projected_end_hours:number|null;required_target_hours:number|null;pace_status:string;recommended_daily_hours:number|null};
  logging_consistency:{consistency_score:number;rolling_14_day_ratio:number;current_streak_days:number;weekday_distribution:Array<{day:string;count:number;intensity:number}>};
  applications:{kairos:{applied:number;interviews:number;offers:number;applied_to_interview_rate:number|null;interview_to_offer_rate:number|null};external:{applied:number;interviews:number;offers:number;applied_to_interview_rate:number|null;interview_to_offer_rate:number|null};median_response_turnaround_days:number|null;next_best_action:string};
  griffin:{trajectory:Array<{version:number;score:number}>;version_delta:number|null;rubric_dimensions:Array<{dimension:string;score:number|null}>;cohort_benchmark:{scope:string;sample_size:number;dimensions:Record<string,number|null>};lowest_dimension:{dimension:string;score:number}|null;recommendation:string};
};
type FacultyDS = {
  cohort_size:number;
  cohort_health_summary?: {total_active_mentees:number;thriving:number;needs_attention:number;average_report_quality:number|null;weekly_log_approval_rate:number|null};
  mentee_detailed_matrix?: Array<{student_id:number;student_name:string;student_number:string|null;company_name:string|null;hours_logged:number;target_hours:number|null;hours_pct:number|null;approved_logs_pct:number|null;latest_griffin_score:number|null;griffin_delta:number|null;student_self_rating:number|null;industry_mentor_rating:number|null;faculty_rating:number|null;status_badge:string;plain_reason:string;next_recommended_action:string;log_consistency_percent:number;weekly_reviews_missing:number}>;
  weekly_cohort_progress?: Array<{week_label:string;avg_hours_pct:number|null;log_approval_pct:number|null;avg_griffin_quality:number|null;mentor_review_completion_pct:number|null}>;
  risk_matrix:Array<{student_id:number;student_name:string;risk_score:number;risk_tier:string;risk_drivers:string[];log_consistency_percent:number;latest_griffin_score:number|null}>;
  engagement_griffin_correlation:{pearson_r:number|null;sample_size:number;bins:Array<{consistency_band:string;count:number;average_griffin_score:number|null}>};
  feedback_divergence:Array<{student_id:number;student_name:string;week_number:number;student_self_rating:number;faculty_mentor_rating:number|null;industry_mentor_rating:number;difference:number;direction:string}>;
  review_workload:{average_turnaround_hours:number|null;weekly_review_load_next_14_days:number;turnaround_sample_size:number};
};


const DEMO_MODE = import.meta.env.VITE_KAIROS_DEMO_DATA === "true";
const surface = "liquid-glass-card";
const AMBER = "#D97706";
const CORAL = "#E11D48";
const STAGE_PALETTE = ["#0F766E", "#0D9488", "#14B8A6", "#2DD4BF", "#99F6E4"];
const SAMPLE_TREND: TrendPoint[] = [
  {period:"Jul",primary:8,secondary:5,dateKey:"Sample"},
  {period:"Aug",primary:12,secondary:9,dateKey:"Sample"},
  {period:"Sep",primary:15,secondary:12,dateKey:"Sample"},
  {period:"Oct",primary:19,secondary:17,dateKey:"Sample"},
  {period:"Nov",primary:24,secondary:20,dateKey:"Sample"},
  {period:"Dec",primary:29,secondary:27,dateKey:"Sample"}
];
const SAMPLE_PIPELINE = [
  {stage:"Applied",count:18},{stage:"Shortlisted",count:12},{stage:"Interview",count:8},
  {stage:"Selected",count:5},{stage:"Active",count:4}
];
const status = (row: Row) => (row.status || "").toUpperCase();
const parseTime = (value?: string | null) => value ? new Date(value).getTime() : NaN;
const localDateKey = (date:Date) => [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
const firstName = (account: KairosAccount | null) => account?.full_name?.trim().split(/\s+/)[0] || "there";

function GlassTooltip({active,payload,label}:{active?:boolean;payload?:Array<{name?:string;value?:number;color?:string}>;label?:string}) {
  if (!active || !payload?.length) return null;
  return <div className="liquid-glass-tooltip px-3 py-2">
    <p className="mb-1 text-[11px] font-semibold text-slate-700">{label}</p>
    {payload.map((item,index)=><p key={item.name||index} className="text-xs tabular-nums text-slate-800">
      <span className="mr-2 inline-block size-2 rounded-full" style={{background:item.color||"#64748b"}}/>
      {item.name}: <strong>{item.value ?? "—"}</strong>
    </p>)}
  </div>;
}

function KpiCard({metric}:{metric:Metric}) {
  const Icon=metric.icon;
  return <Link to={metric.href} className={surface+" group relative flex min-h-[154px] min-w-0 flex-col justify-between overflow-visible px-5 py-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"}>
    <div className="flex min-w-0 items-start justify-between gap-3">
      <span className="min-w-0 pr-1 text-[10px] font-bold uppercase leading-4 tracking-[0.08em] text-slate-500">{metric.label}</span>
      <LiquidGlassHighlight className="liquid-glass-icon-chip shrink-0 rounded-xl p-2 text-slate-700"><Icon className="size-4"/></LiquidGlassHighlight>
    </div>
    <div className="min-w-0 pr-7"><p className="text-3xl font-bold tracking-tight tabular-nums text-slate-900">{metric.value}</p><p className="mt-1 whitespace-normal break-words text-[11px] leading-[1.45] text-slate-600">{metric.note}</p>
    </div>
    <span className="liquid-glass-highlight absolute bottom-3 right-3 flex size-7 items-center justify-center rounded-full text-slate-600 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-slate-900"><ArrowUpRight className="size-3.5"/></span>
  </Link>;
}
function MetricLegend({color,label,enabled,onClick}:{color:string;label:string;enabled:boolean;onClick:()=>void}) {
  return <button type="button" aria-pressed={enabled} onClick={onClick} className={"inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-semibold transition "+(enabled?"liquid-glass-highlight text-slate-800":"border-transparent bg-slate-100/35 text-slate-500")}>
    <span className="size-2 rounded-full" style={{background:enabled?color:"#94a3b8"}}/>{label}
  </button>;
}


export default function RoleKpiDashboard({role="student"}:{role?:Role}) {
  const {account}=useAuth();
  const { appearance } = useWorkspaceAppearance();
  const isDark = appearance.theme === "dark" || (appearance.theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const chartInk = isDark ? "rgba(255,255,255,.75)" : "#64748b";
  const chartGrid = isDark ? "rgba(255,255,255,.12)" : "#E2E8F0";
  const isStudent=role==="student";
  const isFaculty=role==="faculty";
  const [summary,setSummary]=useState<Summary|null>(null);
  const [applications,setApplications]=useState<Row[]|null>(null);
  const [reports,setReports]=useState<Row[]|null>(null);
  const [logs,setLogs]=useState<Row[]|null>(null);
  const [placements,setPlacements]=useState<Row[]|null>(null);
  const [results,setResults]=useState<Row[]|null>(null);
  const [feedback,setFeedback]=useState<Row[]|null>(null);
  const [mentees,setMentees]=useState<Row[]|null>(null);
  const [externalAppCount,setExternalAppCount]=useState<number|null>(null);
  const [externalDueReminders,setExternalDueReminders]=useState<ReminderSummary[]>([]);
  const [studentInsights,setStudentInsights]=useState<StudentDS|null>(null);
  const [facultyInsights,setFacultyInsights]=useState<FacultyDS|null>(null);
  const [studentPerformance,setStudentPerformance]=useState<PerformanceResponse|null>(null);
  const [collectivePerformance,setCollectivePerformance]=useState<CollectivePerformanceData|null>(null);
  const [showCollective,setShowCollective]=useState(false);
  const [busy,setBusy]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");
  const [range,setRange]=useState<Period>("6 months");
  const [showPrimary,setShowPrimary]=useState(true);
  const [showSecondary,setShowSecondary]=useState(true);
  const [tab,setTab]=useState<Tab>("Action Required");
  const [stageFilter,setStageFilter]=useState<string|null>(null);
  const [personalize,setPersonalize]=useState(false);
  const [visible,setVisible]=useState({kpis:true,trends:true,pipeline:true,queue:true});
  const [kpiVisibility,setKpiVisibility]=useState<Record<string,boolean>>({});
  const [selectedMenteeId,setSelectedMenteeId]=useState<number|null>(null);
  const [qualityView,setQualityView]=useState<"bars"|"radar">("bars");
  const [jobRecommendations,setJobRecommendations]=useState<JobRecommendation[]>([]);
  const [jobRecommendationsLoading,setJobRecommendationsLoading]=useState(false);
  const [jobRecommendationsError,setJobRecommendationsError]=useState("");
  

  const load=useCallback(async()=>{
    if(!account){setBusy(false);return;}
    setRefreshing(true);setBusy(true);setError("");
    if(DEMO_MODE && (isStudent || isFaculty)){
      if(isStudent){
        setSummary(studentDemoData.summary);setApplications(studentDemoData.applications);setReports(studentDemoData.reports);
        setLogs(studentDemoData.logs);setPlacements(studentDemoData.placements);setResults(studentDemoData.results);
        setFeedback(studentDemoData.feedback);setMentees(null);setExternalAppCount(studentDemoData.externalAppCount);
        setExternalDueReminders(studentDemoData.externalDueReminders);setStudentInsights(studentDemoData.insights);setFacultyInsights(null);setStudentPerformance(null);setCollectivePerformance(null);
      }else{
        setSummary(facultyDemoData.summary);setMentees(facultyDemoData.mentees);setReports(facultyDemoData.reports);
        setLogs(facultyDemoData.logs);setFeedback(facultyDemoData.feedback);setApplications(null);setPlacements(null);
        setResults(null);setExternalAppCount(null);setExternalDueReminders([]);setStudentInsights(null);setFacultyInsights(facultyDemoData.insights);setStudentPerformance(null);setCollectivePerformance(null);
      }
      setBusy(false);setRefreshing(false);return;
    }
    const optional=async<T,>(url:string):Promise<T|null>=>{try{return await apiRequest<T>(url);}catch{return null;}};
    const feedbackRows=async(participationList:FeedbackParticipationList|null):Promise<Row[]|null>=>{
      if(!participationList)return null;
      const records=await Promise.all(participationList.items.map(async participation=>{
        const detail=await optional<{items:Row[]}>(`/internship-feedback/participations/${participation.id}`);
        return detail?.items.map(item=>({...item,participation_id:participation.id,participation_title:participation.title,student_id:participation.student_id}))??null;
      }));
      return records.some(record=>record===null)?null:records.flatMap(record=>record??[]);
    };
    try {
      if(isStudent){
        const [overview,a,r,l,p,s,feedbackList,externalApps,externalReminderData,dsData,performanceData]=await Promise.all([
          getRoleDashboard(account) as Promise<Summary>,
          optional<{items:Row[]}>("/modules/applications/tracker/me"),
          optional<{items:Row[]}>("/reports/me"),
          optional<{items:Row[]}>("/modules/internships/work-logs/me"),
          optional<{items:Row[]}>("/modules/internships/placements/me"),
          optional<{items:Row[]}>("/academic-results/me"),
          optional<FeedbackParticipationList>("/internship-feedback/participations"),
          optional<ExternalAppSummary>("/student/external-applications"),
          optional<ExternalReminderSummary>("/student/external-applications/reminders/upcoming"),
          optional<StudentDS>("/analytics/student/ds-insights"),
          optional<PerformanceResponse>("/analytics/performance/me")
        ]);
        const weeklyFeedback=await feedbackRows(feedbackList);
        setSummary(overview??null);setApplications(a?.items??null);setReports(r?.items??null);setLogs(l?.items??null);
        setPlacements(p?.items??null);setResults(s?.items??null);setFeedback(weeklyFeedback);setMentees(null);
        setExternalAppCount(externalApps?.items.length??null);setExternalDueReminders(externalReminderData?.items??[]);setStudentInsights(dsData);setFacultyInsights(null);setStudentPerformance(performanceData??null);setCollectivePerformance(performanceData?.collective??null);
      } else if(isFaculty) {
        const [dashboard,reportData,logData,feedbackList,dsData,collectiveData]=await Promise.all([
          optional<FacultyDashboardPayload>("/faculty/dashboard"),
          optional<{items:Row[]}>("/reports/faculty/me"),
          optional<{items:Row[]}>("/modules/internships/work-logs/supervised"),
          optional<FeedbackParticipationList>("/internship-feedback/participations"),
          optional<FacultyDS>("/analytics/faculty/ds-insights"),
          optional<CollectivePerformanceData>("/analytics/performance/collective")
        ]);
        const weeklyFeedback=await feedbackRows(feedbackList);
        setSummary(dashboard?.kpis??null);setMentees(dashboard?.mentees??null);setReports(reportData?.items??null);
        setLogs(logData?.items??null);setFeedback(weeklyFeedback);setApplications(null);setPlacements(null);setResults(null);setExternalAppCount(null);setExternalDueReminders([]);setStudentInsights(null);setFacultyInsights(dsData);setStudentPerformance(null);setCollectivePerformance(collectiveData??null);
      } else {
        const [overview,placementData,reportData]=await Promise.all([
          getRoleDashboard(account) as Promise<Summary>,
          optional<{items:Row[]}>("/modules/internships/placements/pending-confirmation"),
          optional<{items:Row[]}>("/reports"),
          optional<CollectivePerformanceData>("/analytics/performance/collective")
        ]);
        setSummary(overview??null);setApplications(null);setLogs(null);setFeedback(null);setMentees(null);
        setPlacements(placementData?.items??null);setReports(reportData?.items??null);setResults(null);setExternalAppCount(null);setExternalDueReminders([]);setStudentInsights(null);setFacultyInsights(null);setStudentPerformance(null);setCollectivePerformance(collectiveData??null);
      }
    } catch(cause) {
      setError(cause instanceof Error?cause.message:"Dashboard data could not be loaded.");
    } finally {setBusy(false);setRefreshing(false);}
  },[account,isStudent,isFaculty]);

  useEffect(()=>{
    if(!isStudent || !account){setJobRecommendations([]);return;}
    const controller=new AbortController();
    setJobRecommendationsLoading(true);setJobRecommendationsError("");
    apiRequest<JobRecommendationResponse>("/student/recommendations/jobs?limit=5",{signal:controller.signal})
      .then(data=>{if(!controller.signal.aborted)setJobRecommendations(data.top_recommendations??[]);})
      .catch(error=>{if(!controller.signal.aborted)setJobRecommendationsError(error instanceof Error?error.message:"Recommendations could not be loaded.");})
      .finally(()=>{if(!controller.signal.aborted)setJobRecommendationsLoading(false);});
    return ()=>controller.abort();
  },[account,isStudent]);
  useEffect(()=>{void load();},[load]);
  useEffect(()=>{
    try {
      const raw=window.localStorage.getItem("kairos.dashboard.widgets.v3");
      if(raw){const saved=JSON.parse(raw) as Partial<typeof visible>;setVisible(current=>({...current,...saved}));}
      const rawKpis=window.localStorage.getItem("kairos.dashboard.kpis.v1");
      if(rawKpis)setKpiVisibility(JSON.parse(rawKpis) as Record<string,boolean>);
    } catch { /* private browsing may deny persistent storage */ }
  },[]);

  const toggle=(key:keyof typeof visible)=>{
    setVisible(current=>{
      const next={...current,[key]:!current[key]};
      try{window.localStorage.setItem("kairos.dashboard.widgets.v3",JSON.stringify(next));}catch{/* preferences remain usable in memory */}
      return next;
    });
  };
  const trend=useMemo(()=>{
    const length=range==="30 days"?30:range==="6 months"?6:12;
    const now=new Date();
    const points:TrendPoint[]=Array.from({length},(_,index)=>{
      const d=range==="30 days"?new Date(now.getFullYear(),now.getMonth(),now.getDate()-29+index):new Date(now.getFullYear(),now.getMonth()-length+1+index,1);
      const label=range==="30 days"?d.toLocaleDateString(undefined,{day:"numeric",month:"short"}):d.toLocaleDateString(undefined,{month:"short",year:"2-digit"});
      return{dateKey:range==="30 days"?localDateKey(d):[d.getFullYear(),String(d.getMonth()+1).padStart(2,"0")].join("-"),period:label,primary:0,secondary:0};
    });
    const lookup=new Map(points.map(point=>[point.dateKey,point]));
    const add=(rows:Row[]|null,keyOf:(row:Row)=>string|undefined,field:"primary"|"secondary")=>{
      (rows??[]).forEach(row=>{const time=parseTime(keyOf(row));if(!Number.isFinite(time))return;const date=new Date(time);const key=range==="30 days"?localDateKey(date):[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0")].join("-");const point=lookup.get(key);if(point)point[field]+=1;});
    };
    if(isStudent){
      add(logs,row=>row.work_date??row.log_date??row.created_at??undefined,"primary");
      add(reports,row=>row.created_at??undefined,"secondary");
      add(feedback,row=>row.created_at??undefined,"secondary");
    } else if(isFaculty){
      add(logs,row=>row.work_date??row.log_date??row.created_at??undefined,"primary");
      add(feedback,row=>row.created_at??undefined,"secondary");
      add(reports,row=>row.created_at??undefined,"secondary");
    } else {
      (summary?.activity_by_day??[]).forEach(item=>{
        const date=new Date(`${item.date}T12:00:00`);
        const key=range==="30 days"?localDateKey(date):[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0")].join("-");
        const point=lookup.get(key);
        if(point){
          point.primary+=item.applications+item.placements;
          point.secondary+=item.griffin_evaluations+item.blind_qa_completions;
        }
      });
    }
    return points;
  },[range,isStudent,isFaculty,logs,reports,feedback,summary]);

  const pipeline=useMemo(()=>{
    if(isStudent){
      const stages=["APPLIED","SHORTLISTED","INTERVIEW","SELECTED","ACTIVE"];
      return stages.map(stage=>({stage:stage[0]+stage.slice(1).toLowerCase(),count:applications?.filter(row=>status(row)===stage).length??0}));
    }
    if(isFaculty)return [
      {stage:"Logs",count:logs?.length??0},{stage:"Self",count:feedback?.filter(row=>row.reviewer_type==="student_self").length??0},
      {stage:"Faculty",count:feedback?.filter(row=>row.reviewer_type==="faculty_mentor").length??0},
      {stage:"Industry",count:feedback?.filter(row=>row.reviewer_type==="industry_mentor").length??0},
      {stage:"Reports",count:reports?.length??0}
    ];
    const stages=summary?.application_stage_counts??{};
    const stageCount=(...keys:string[])=>keys.reduce((total,key)=>total+(stages[key]??0),0);
    return [
      {stage:"Applied",count:stageCount("APPLIED","SUBMITTED")},
      {stage:"Shortlisted",count:stageCount("SHORTLISTED")},
      {stage:"Interview",count:stageCount("INTERVIEW","UNDER_REVIEW")},
      {stage:"Selected",count:stageCount("SELECTED","ACCEPTED","OFFERED")},
      {stage:"Active",count:summary?.active_internships??0}
    ];
  },[isStudent,isFaculty,applications,logs,feedback,reports,summary]);

  const submittedLogs=logs===null?"—":String(logs.filter(row=>["SUBMITTED","INDUSTRY_REVIEWED","REVIEWED"].includes(status(row))).length);
  const pendingReviews=isFaculty
    ? summary?.pending_weekly_reviews==null?"—":String(summary.pending_weekly_reviews)
    : feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="student_self"&&["DRAFT","RETURNED"].includes(status(row))).length);
  const selfFeedbackCount=feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="student_self").length);
  const facultyFeedbackCount=feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="faculty_mentor").length);
  const industryFeedbackCount=feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="industry_mentor").length);
  const griffinScore=results?.[0]?.total_score==null?"—":String(results[0].total_score);
  const activePlacements=summary?.active_internships==null?"—":String(summary.active_internships);
  const pendingMentorships=summary?.pending_mentorships==null?"—":String(summary.pending_mentorships);
  const griffinEvaluations=summary?.griffin_evaluations==null?"—":String(summary.griffin_evaluations);
  const blindQaPassRate=summary?.blind_qa_pass_rate==null?"—":`${summary.blind_qa_pass_rate.toFixed(1)}%`;

  const totalHoursLogged=studentInsights?.weekly_work_and_quality?.items.reduce((sum,item)=>sum+item.hours_logged,0)??null;
  const totalApprovedLogs=studentInsights?.weekly_work_and_quality?.items.reduce((sum,item)=>sum+item.approved_logs,0)??0;
  const totalResolvedLogs=studentInsights?.weekly_work_and_quality?.items.reduce((sum,item)=>sum+item.approved_logs+item.revision_logs,0)??0;
  const logQualityPct=totalResolvedLogs?Math.round(totalApprovedLogs/totalResolvedLogs*100):null;
  const overallIndex=studentInsights?.overall_performance_index?.score??null;
  const latestGriffin=studentInsights?.griffin.trajectory.length?studentInsights.griffin.trajectory[studentInsights.griffin.trajectory.length-1].score:null;
  const performance = studentPerformance;
  const cohort = collectivePerformance?.collective_kpis;
  const trendRows = collectivePerformance?.collective_weekly_trend ?? [];
  const previousMonth = trendRows.length >= 5 ? trendRows[trendRows.length - 5] : null;
  const latestTrend = trendRows.length ? trendRows[trendRows.length - 1] : null;
  const monthDelta = (field: "avg_overall" | "avg_skill" | "avg_profile" | "avg_internship" | "avg_experience") =>
    latestTrend && previousMonth ? latestTrend[field] - previousMonth[field] : null;
  const signedDelta = (delta: number | null) => delta === null ? "Monthly delta unavailable" : `${delta > 0 ? "+" : ""}${delta.toFixed(1)} vs 4 weeks earlier`;
  const kpis:Metric[]=[
    {label:"OVERALL PERFORMANCE INDEX",value:isStudent?(performance?.overall_performance_score.toFixed(1)??"—"):(cohort?.cohort_avg_performance.toFixed(1)??"—"),note:isStudent?(performance?performance.tier+" · Top "+Math.max(0,100-performance.percentile_rank).toFixed(0)+"%": "Awaiting verified performance data"):`Cohort average · ${signedDelta(monthDelta("avg_overall"))}`,icon:GraduationCap,href:isStudent?"/student/profile":isFaculty?"/faculty/progress":"/institution/dashboard"},
    {label:"SKILL SCORE (25%)",value:isStudent?(performance?.pillars.skill_score.toFixed(1)??"—"):(cohort?.avg_skill_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.verified_skill_count} verified · ${performance.metrics.applied_skill_count} applied`:`Verified and applied skills · ${signedDelta(monthDelta("avg_skill"))}`,icon:Award,href:isStudent?"/student/profile":"/faculty/progress"},
    {label:"PROFILE & ACADEMICS (20%)",value:isStudent?(performance?.pillars.profile_score.toFixed(1)??"—"):(cohort?.avg_profile_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.profile_completeness_pct}% complete · CGPA ${performance.metrics.cgpa??"—"}`:`Profile and academic readiness · ${signedDelta(monthDelta("avg_profile"))}`,icon:GraduationCap,href:isStudent?"/student/profile":"/institution/dashboard"},
    {label:"INTERNSHIP EXECUTION (35%)",value:isStudent?(performance?.pillars.internship_score.toFixed(1)??"—"):(cohort?.avg_internship_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.logged_hours.toFixed(1)} h logged · Griffin ${performance.metrics.griffin_quality_score.toFixed(1)}`:`Execution and review quality · ${signedDelta(monthDelta("avg_internship"))}`,icon:BriefcaseBusiness,href:isStudent?"/internships/during":"/faculty/progress"},
    {label:"EXPERIENCE & PORTFOLIO (20%)",value:isStudent?(performance?.pillars.experience_score.toFixed(1)??"—"):(cohort?.avg_experience_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.verified_portfolio_items} projects/certs · ${performance.metrics.verified_naac_records} NAAC proofs · ${performance.metrics.progressed_applications} applications`:`Verified progression · ${signedDelta(monthDelta("avg_experience"))}`,icon:FileCheck2,href:isStudent?"/student/profile":"/institution/dashboard"}
  ];

  const [previewTrend,setPreviewTrend]=useState(false);
  const [clock,setClock]=useState(()=>new Date());
  useEffect(()=>{const timer=window.setInterval(()=>setClock(new Date()),60000);return()=>window.clearInterval(timer);},[]);
  const greeting=clock.getHours()<12?"Good morning":clock.getHours()<17?"Good afternoon":"Good evening";
  const greetingMark=clock.getHours()<12?" ☀":"";
  const [previewPipeline,setPreviewPipeline]=useState(false);
  const hasTrend=trend.some(point=>point.primary>0||point.secondary>0);
  const hasPipeline=pipeline.some(point=>point.count>0);
  const useTrendSample=previewTrend&&!hasTrend;
  const usePipelineSample=previewPipeline&&!hasPipeline;
  const filteredPipeline=stageFilter?pipeline.filter(item=>item.stage===stageFilter):pipeline;
  const queue:QueueItem[]=isStudent?[
    {title:"Log today's internship work",detail:"Keep your participation log current",to:"/internships/during",action:"Log Today's Work"},
    {title:"Submit your weekly review",detail:"Complete your student self-review",to:"/internships/feedback",action:"Submit Week Review"},
    {title:"Inspect latest Griffin report",detail:griffinScore==="—"?"No published score yet":"Latest published score: "+griffinScore,to:"/griffin/core",action:"Inspect SHA-256 Report"},
    {title:"External & Foreign Applications",detail:externalAppCount===null?"Application data unavailable":externalAppCount+" tracked application(s) · "+externalDueReminders.length+" due reminder(s)",to:"/student/external-applications",action:"Manage Applications"}
  ]:isFaculty?[
    {title:"Review assigned mentees",detail:(mentees?.length??0)+" mentee records",to:"/faculty/progress",action:"Review Mentees"},
    {title:"Submit outstanding weekly feedback",detail:pendingReviews+" pending review record(s)",to:"/internships/feedback",action:"Submit Reviews"},
    {title:"Open report evaluation queue",detail:(reports?.length??0)+" report record(s)",to:"/faculty/progress",action:"Review Reports"}
  ]:[
    {title:"Confirm pending internship placements",detail:pendingMentorships+" placements waiting for a faculty supervisor",to:"/institution/operations",action:"Assign Primary Mentor"},
    {title:"Review institution reports",detail:reports===null?"Report data unavailable":reports.length+" available report record(s)",to:"/institution/operations",action:"Review Reports"},
    {title:"Inspect institution audit trail",detail:"View administrative event history",to:"/institution/operations",action:"Open Audit Trail"}
  ];
  const activeQueue=tab==="Action Required"?queue:tab==="Recent Reports & Griffin"?[
    {title:"Reports in scope",detail:reports===null?"Report data unavailable":reports.length+" report record(s)",to:isStudent?"/griffin/core":isFaculty?"/faculty/progress":"/institution/dashboard",action:"Open Reports"},
    {title:"Published Griffin score",detail:griffinScore==="—"?"No published score available":griffinScore+" points",to:isStudent?"/griffin/core":"/faculty/progress",action:"Inspect Report"}
  ]:[
    {title:"Student self feedback",detail:feedback===null?"Feedback data unavailable":selfFeedbackCount+" weekly self-review records",to:isStudent?"/internships/feedback":"/faculty/progress",action:"Open Self Reviews"},
    {title:"Faculty mentor feedback",detail:feedback===null?"Feedback data unavailable":facultyFeedbackCount+" weekly faculty reviews",to:isStudent?"/internships/feedback":"/internships/feedback",action:"Open Faculty Reviews"},
    {title:"Industry mentor feedback",detail:feedback===null?"Feedback data unavailable":industryFeedbackCount+" weekly industry reviews",to:"/internships/feedback",action:"Open Industry Reviews"}
  ];
  const facultyComparisonRows=useMemo(()=> (facultyInsights?.mentee_detailed_matrix??[]).slice().sort((a,b)=>(a.hours_pct??-1)-(b.hours_pct??-1)).map(item=>({...item,display_name:item.student_name.length>15?item.student_name.slice(0,14)+"…":item.student_name})),[facultyInsights]);
  return <main className="relative min-h-screen overflow-x-clip kairos-glass-canvas px-3 pb-10 pt-4 text-slate-900 sm:px-4 lg:px-5">
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_12%_8%,rgba(220,230,215,.35),transparent_38%),radial-gradient(ellipse_at_88%_12%,rgba(219,234,254,.42),transparent_42%)]"/>
    <div className="mx-auto max-w-[1560px] space-y-5">
            <header className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-700">Workspace / {isStudent?"Student":isFaculty?"Faculty":"Administration"}</p><h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950 drop-shadow-[0_1px_0_rgba(255,255,255,.5)]">{greeting}, {firstName(account)}{greetingMark}</h1><p className="mt-1 text-xs text-slate-600">{isStudent?`${submittedLogs} submitted work-log entries · ${pendingReviews} review items need attention`:isFaculty?`${summary?.active_mentees??"—"} mentees in view · ${pendingReviews} pending reviews`:`${summary?.students??"—"} students in scope · ${placements?.length??"—"} placement actions`}</p></div>
        <div className="flex items-center gap-2">{DEMO_MODE&&<span className="rounded-full border border-amber-300 bg-amber-100/80 px-2.5 py-1.5 text-[9px] font-bold uppercase tracking-wider text-amber-900">Demo data · local only</span>}<div className="relative"><button type="button" aria-expanded={personalize} onClick={()=>setPersonalize(value=>!value)} className="inline-flex h-9 items-center gap-2 liquid-glass-highlight rounded-xl px-3 text-xs font-semibold text-slate-800">Personalize view <ChevronDown className="size-3.5"/></button>{personalize&&<div className="absolute right-0 z-30 mt-2 w-64 liquid-glass-highlight rounded-xl p-3"><p className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Visible cards & widgets</p>{(["kpis","trends","pipeline","queue"] as const).map(key=><label key={key} className="flex items-center gap-2 rounded-lg px-2 py-2 text-xs text-slate-700 hover:bg-slate-50"><input type="checkbox" checked={visible[key]} onChange={()=>toggle(key)} className="accent-slate-900"/><span className="capitalize">{key==="kpis"?"Five KPI cards":key==="trends"?"Activity trends":key==="pipeline"?"Pipeline chart":"Action queue"}</span></label>)}{kpis.map(metric=><label key={metric.label} className="flex items-center gap-2 px-2 py-1.5 text-xs text-slate-600"><input type="checkbox" checked={kpiVisibility[metric.label]!==false} onChange={event=>setKpiVisibility(current=>{const next={...current,[metric.label]:event.target.checked};try{localStorage.setItem("kairos.dashboard.kpis.v1",JSON.stringify(next));}catch{/* storage may be blocked */}return next;})}/><span>{metric.label}</span></label>)}</div>}</div><button type="button" onClick={()=>void load()} disabled={refreshing} aria-label="Refresh dashboard" className="flex size-9 items-center justify-center liquid-glass-highlight rounded-xl text-slate-800"><RefreshCw className={"size-4 "+(refreshing?"animate-spin":"")}/></button></div>
      </header>
      {error&&<div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">{error}<button type="button" onClick={()=>void load()} className="font-semibold underline">Retry</button></div>}
      {visible.kpis&&<section aria-label="Key performance indicators" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">{kpis.filter(metric=>kpiVisibility[metric.label]!==false).map(metric=><KpiCard key={metric.label} metric={metric} />)}</section>}

      {visible.kpis&&isStudent&&performance&&<IndividualPerformanceChart data={performance} />}
      {visible.kpis&&collectivePerformance&&(
        <div className="space-y-2">
          {isStudent&&<button type="button" aria-expanded={showCollective} onClick={()=>setShowCollective(value=>!value)} className="rounded-xl border border-white/60 bg-white/35 px-4 py-2 text-xs font-semibold text-slate-800">{showCollective?"Hide":"Where You Stand vs. All Students"} <span className="ml-1">{showCollective?"−":"+"}</span></button>}
          {(!isStudent||showCollective)&&<CollectivePerformanceSection data={collectivePerformance} anonymized={isStudent} compact={isStudent}/>}
        </div>
      )}

      {visible.trends && (
        <LiquidGlassCard as="section" className="p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-slate-900">Activity & Evaluation Trends</h2>
              <p className="mt-1 text-xs text-slate-500">Live role-scoped activity and review milestones across the selected period.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <MetricLegend color={AMBER} label={isStudent ? "Logged Hours / Activity" : isFaculty ? "Mentee Logs" : "Applications & Placements"} enabled={showPrimary} onClick={() => setShowPrimary(value => !value)} />
              <MetricLegend color={CORAL} label={isStudent ? "Reviews & Milestones" : isFaculty ? "Faculty Reviews / Griffin" : "Griffin / Blind QA"} enabled={showSecondary} onClick={() => setShowSecondary(value => !value)} />
              <div className="flex liquid-glass-recessed rounded-lg p-0.5">
                {(["30 days", "6 months", "12 months"] as const).map(item => (
                  <button key={item} type="button" aria-pressed={range === item} onClick={() => setRange(item)} className={"rounded-md px-2.5 py-1.5 text-[10px] font-semibold " + (range === item ? "bg-slate-900 text-white" : "text-slate-500 hover:bg-slate-100")}>{item}</button>
                ))}
              </div>
            </div>
          </div>
          <div className="liquid-glass-recessed mt-4 h-[340px] rounded-2xl p-3">
            {(hasTrend || useTrendSample) ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={useTrendSample ? SAMPLE_TREND : trend} margin={{ top: 16, right: 18, left: -12, bottom: 4 }}>
                  <defs>
                    <linearGradient id="kairosAmberFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={AMBER} stopOpacity={0.18} /><stop offset="100%" stopColor={AMBER} stopOpacity={0} /></linearGradient>
                    <linearGradient id="kairosCoralFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={CORAL} stopOpacity={0.15} /><stop offset="100%" stopColor={CORAL} stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid stroke="#E2E8F0" vertical={false} />
                  <XAxis dataKey="period" tick={{ fontSize: 11, fill: "#475569" }} axisLine={false} tickLine={false} minTickGap={16} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip content={<GlassTooltip />} />
                  {showPrimary && <Area type="monotone" dataKey="primary" name={isStudent ? "Logged hours / work logs" : isFaculty ? "Mentee log submissions" : "Applications / placements"} stroke={AMBER} strokeWidth={2.6} fill="url(#kairosAmberFill)" activeDot={{ r: 4 }} />}
                  {showSecondary && <Area type="monotone" dataKey="secondary" name={isStudent ? "Feedback & report milestones" : isFaculty ? "Faculty reviews & Griffin" : "Griffin & blind QA"} stroke={CORAL} strokeWidth={2.6} fill="url(#kairosCoralFill)" activeDot={{ r: 4 }} />}
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 text-center">
                <Activity className="size-6 text-slate-300" />
                <p className="mt-2 text-sm font-medium text-slate-600">No activity in this period</p>
                <p className="mt-1 text-xs text-slate-400">The curve will populate when new records are submitted.</p>
                <button type="button" onClick={() => setPreviewTrend(true)} className="mt-2 text-xs font-semibold text-blue-700">Preview sample trend</button>
              </div>
            )}
          </div>
          {useTrendSample && <p className="mt-2 text-[10px] text-amber-700">Sample Preview · illustrative values, not stored KAIROS records.</p>}
        </LiquidGlassCard>
      )}

      {isStudent && studentInsights && (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5" aria-label="Student performance summary">
          {[
            ["Overall performance",studentInsights.overall_performance_index?.score==null?"Not enough evidence":studentInsights.overall_performance_index.score+"/100"],
            ["Hours completed",studentInsights.weekly_work_and_quality?.items.reduce((sum,item)=>sum+item.hours_logged,0).toFixed(1)+" h"],
            ["Log approval",studentInsights.weekly_work_and_quality?.items.length ? (()=>{const rows=studentInsights.weekly_work_and_quality.items;const approved=rows.reduce((sum,item)=>sum+item.approved_logs,0);const reviewed=rows.reduce((sum,item)=>sum+item.approved_logs+item.pending_logs+item.revision_logs,0);return reviewed?Math.round(approved/reviewed*100)+"%":"Not reviewed";})() : "No logs"],
            ["Latest Griffin",studentInsights.griffin.trajectory.length===0?"—":studentInsights.griffin.trajectory[studentInsights.griffin.trajectory.length-1].score+"/100"],
            ["Top job match",jobRecommendations[0]?.match_percentage==null?"—":Math.round(jobRecommendations[0].match_percentage)+"%"],
          ].map(([label,value])=><div key={label} className="liquid-glass-card p-3"><p className="text-[9px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-xl font-semibold tabular-nums text-slate-900">{value}</p></div>)}
        </div>
      )}
      {isStudent && studentInsights && (
        <section className="grid grid-cols-1 gap-4" aria-label="Detailed student performance and quality">
          <div className="liquid-glass-card p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-[10px] font-bold uppercase tracking-[.12em] text-slate-500">Your current standing</p><h2 className="mt-1 text-lg font-semibold">Performance at a glance</h2><p className="mt-1 text-xs text-slate-600">{studentInsights.overall_performance_index?.explanation ?? "Scores are calculated only when the required source records are available."}</p></div>
              <span className="rounded-full border border-white/70 bg-white/60 px-3 py-1.5 text-xs font-semibold">{studentInsights.overall_performance_index?.tier ?? "Evidence-based view"}</span>
            </div>
            <p className="mt-3 text-sm font-medium text-slate-800">{studentInsights.weekly_work_and_quality?.plain_summary ?? "Weekly work-log totals will appear as saved entries become available."}</p>
          </div>
          <div className="liquid-glass-card p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">Weekly hours & log sign-off quality</h3><p className="mt-1 text-xs text-slate-500">Hours come from saved work logs. Dashed line is an illustrative 40-hour reference, not an institution-set target.</p></div><Link to="/internships/during" className="text-xs font-semibold text-blue-700">Open work log ↗</Link></div>
            <div className="mt-3 h-[280px]"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={(studentInsights.weekly_work_and_quality?.items??[]).map(item=>({...item,approved_hours:item.hours_logged*item.approved_logs/Math.max(1,item.approved_logs+item.pending_logs+item.revision_logs),pending_hours:item.hours_logged*item.pending_logs/Math.max(1,item.approved_logs+item.pending_logs+item.revision_logs),revision_hours:item.hours_logged*item.revision_logs/Math.max(1,item.approved_logs+item.pending_logs+item.revision_logs)}))} margin={{top:12,right:12,left:0,bottom:4}}><CartesianGrid stroke={chartGrid} vertical={false}/><XAxis dataKey="week_label" tick={{fontSize:10,fill:chartInk}}/><YAxis yAxisId="hours" tick={{fontSize:10,fill:chartInk}}/><YAxis yAxisId="quality" orientation="right" domain={[0,100]} tick={{fontSize:10,fill:chartInk}}/><Tooltip content={<GlassTooltip/>}/><ReferenceLine yAxisId="hours" y={40} stroke="#64748B" strokeDasharray="6 4" label={{value:"40h reference",fill:chartInk,fontSize:10}}/><Bar yAxisId="hours" stackId="hours" dataKey="approved_hours" name="Approved hours" fill="#059669"/><Bar yAxisId="hours" stackId="hours" dataKey="pending_hours" name="Pending review hours" fill="#D97706"/><Bar yAxisId="hours" stackId="hours" dataKey="revision_hours" name="Needs revision hours" fill="#E11D48" radius={[6,6,0,0]}/><Line yAxisId="quality" dataKey="quality_pct" name="Approved logs (%)" stroke={AMBER} strokeWidth={2.5} connectNulls/></ComposedChart></ResponsiveContainer></div>
            <details className="mt-3 rounded-xl border border-white/65 bg-white/35 p-3"><summary className="cursor-pointer text-xs font-semibold text-slate-800">View weekly log breakdown</summary><div className="mt-3 overflow-x-auto"><table className="w-full min-w-[520px] text-left text-xs"><thead><tr className="text-[10px] uppercase tracking-wide text-slate-500"><th className="py-2">Week</th><th>Total h</th><th>Approved logs</th><th>Pending logs</th><th>Revision logs</th><th>Approval</th></tr></thead><tbody>{(studentInsights.weekly_work_and_quality?.items??[]).map(item=><tr key={item.week_start} className="border-t border-white/60"><td className="py-2">{item.week_label}</td><td className="tabular-nums">{item.hours_logged.toFixed(1)}</td><td className="tabular-nums">{item.approved_logs}</td><td className="tabular-nums">{item.pending_logs}</td><td className="tabular-nums">{item.revision_logs}</td><td className="tabular-nums">{item.quality_pct===null?"—":item.quality_pct+"%"}</td></tr>)}</tbody></table></div></details>
          </div>
          <div className="liquid-glass-card p-4 sm:p-5"><h3 className="text-base font-semibold">Report quality & academic growth</h3><p className="mt-1 text-xs text-slate-500">Griffin scores are shown beside report versions. Academic marks are omitted until recorded.</p><div className="mt-3 h-[260px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={studentInsights.report_and_academic_growth??[]} margin={{top:12,right:12,left:0,bottom:4}}><CartesianGrid stroke={chartGrid} vertical={false}/><XAxis dataKey="stage" tick={{fontSize:10,fill:chartInk}}/><YAxis domain={[0,100]} tick={{fontSize:10,fill:chartInk}}/><Tooltip content={<GlassTooltip/>}/><Area type="monotone" dataKey="report_quality" name="Griffin report quality" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.13} connectNulls/><Line type="monotone" dataKey="academic_score" name="Academic score" stroke="#0284C7" connectNulls/></AreaChart></ResponsiveContainer></div>{studentInsights.griffin.version_delta!==null&&<p className="mt-2 text-xs font-semibold text-slate-700">Latest Griffin trajectory: {studentInsights.griffin.version_delta>0?"+":""}{studentInsights.griffin.version_delta} points from first to latest recorded version.</p>}</div>
          <div className="liquid-glass-card p-4 sm:p-5"><div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="text-base font-semibold">Five-pillar quality scorecard</h3><p className="mt-1 text-xs text-slate-500">Solid bars show your score. Dashed ticks show class averages when available.</p></div><div className="flex rounded-lg border border-white/70 bg-white/40 p-0.5"><button type="button" aria-pressed={qualityView==="bars"} onClick={()=>setQualityView("bars")} className={"rounded-md px-3 py-1.5 text-[10px] font-semibold "+(qualityView==="bars"?"bg-slate-900 text-white":"text-slate-600")}>Bars</button><button type="button" aria-pressed={qualityView==="radar"} onClick={()=>setQualityView("radar")} className={"rounded-md px-3 py-1.5 text-[10px] font-semibold "+(qualityView==="radar"?"bg-slate-900 text-white":"text-slate-600")}>Radar</button></div></div>{qualityView==="bars"?<div className="mt-4 space-y-4">{(studentInsights.quality_dimensions??[]).map(item=><div key={item.dimension}><div className="flex flex-wrap items-center justify-between gap-2 text-xs"><span className="font-semibold text-slate-800">{item.dimension}</span><span className="tabular-nums text-slate-600">Score {item.score===null?"Not recorded":item.score+"/100"} · Class avg {item.cohort_avg===null?"Not available":item.cohort_avg}</span></div><div className="relative mt-2 h-2 overflow-visible rounded-full bg-slate-200/70"><div className="h-full rounded-full bg-teal-600" style={{width:(item.score===null?0:Math.max(0,Math.min(100,item.score)))+"%"}}/>{item.cohort_avg!==null&&<span className="absolute -top-1.5 h-5 border-l-2 border-dashed border-amber-600" style={{left:Math.max(0,Math.min(100,item.cohort_avg))+"%"}}/>}</div><p className="mt-1 text-[11px] text-slate-500">{item.improvement_tip}</p></div>)}</div>:<div className="mt-3 h-[290px]"><ResponsiveContainer width="100%" height="100%"><RadarChart data={studentInsights.quality_dimensions??[]}><PolarGrid stroke={chartGrid}/><PolarAngleAxis dataKey="dimension" tick={{fontSize:9,fill:chartInk}}/><PolarRadiusAxis domain={[0,100]} tick={{fontSize:9,fill:chartInk}}/><Radar dataKey="score" name="Your score" stroke="#0D9488" fill="#2DD4BF" fillOpacity={0.25}/><Radar dataKey="cohort_avg" name="Class average" stroke="#D97706" fill="#FBBF24" fillOpacity={0.12}/><Tooltip content={<GlassTooltip/>}/></RadarChart></ResponsiveContainer></div>}{(()=>{const scored=(studentInsights.quality_dimensions??[]).filter(item=>item.score!==null);const weakest=scored.sort((a,b)=>(a.score??0)-(b.score??0))[0];return weakest?<p className="mt-4 rounded-xl border border-amber-200/70 bg-amber-50/70 p-3 text-[11px] text-amber-950"><strong>How to boost {weakest.dimension}:</strong> {weakest.improvement_tip}</p>:<p className="mt-4 text-[11px] text-slate-500">Personalised improvement tips appear as evaluations are recorded.</p>;})()}</div>
        </section>
      )}
      {isStudent && (
        <section className="liquid-glass-card min-w-0 overflow-hidden p-4 sm:p-5" aria-label="Top five recommended opportunities">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/55 pb-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Semantic skill matching</p><h2 className="mt-1 text-base font-semibold text-slate-900">Top 5 Recommended Opportunities For You</h2><p className="mt-1 text-[11px] text-slate-600">Ranked by skill similarity, profile relevance and academic/career fit.</p></div><Link to="/jobs" className="text-[11px] font-semibold text-blue-700">Explore jobs ↗</Link></div>
          {jobRecommendationsError&&<p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{jobRecommendationsError}</p>}
          {jobRecommendationsLoading?<div className="mt-4 space-y-2">{[1,2,3].map(n=><div key={n} className="h-16 animate-pulse rounded-xl bg-white/45"/>)}</div>
          :jobRecommendations.length===0?<div className="mt-4 rounded-xl border border-dashed border-white/70 bg-white/20 p-5 text-center"><Award className="mx-auto size-6 text-slate-500"/><p className="mt-2 text-sm font-semibold text-slate-800">Build your skill profile to unlock recommendations</p><p className="mt-1 text-xs text-slate-600">Add skills, projects, certifications or reviewed internship logs to receive relevant opportunities.</p><Link to="/student/profile" className="mt-2 inline-flex text-xs font-semibold text-blue-700">Update profile ↗</Link></div>
          :<div className="mt-3 space-y-2">{jobRecommendations.slice(0,5).map((item,index)=>{const tone=item.match_percentage>=80?"bg-emerald-600/15 text-emerald-800":item.match_percentage>=65?"bg-blue-600/15 text-blue-800":"bg-amber-500/20 text-amber-900";return <article key={item.opportunity_id} className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/55 bg-white/30 p-3 sm:flex-row sm:items-center"><span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-bold text-white tabular-nums">{index+1}</span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-900">{item.title}</p><p className="truncate text-[11px] text-slate-600">{item.company_name} · {item.location} · {item.stipend_display}</p><div className="mt-1 flex flex-wrap gap-1">{item.exact_matched_skills.slice(0,2).map(skill=><span key={skill.required} className="rounded-md bg-emerald-100/80 px-1.5 py-0.5 text-[10px] text-emerald-900">{skill.required} ✓</span>)}{item.semantic_matched_skills.slice(0,2).map(skill=><span key={skill.required} title={`Matched via ${skill.matched_via}`} className="rounded-md border border-blue-200 bg-blue-50/70 px-1.5 py-0.5 text-[10px] text-blue-900">✦ {skill.matched_via} → {skill.required} {Math.round(skill.similarity*100)}%</span>)}{item.missing_skills.length>0&&<span className="rounded-md bg-amber-100/80 px-1.5 py-0.5 text-[10px] text-amber-900">+{item.missing_skills.length} skills to learn</span>}</div></div><div className="flex shrink-0 items-center justify-between gap-3 sm:flex-col sm:items-end"><span className={`rounded-full px-2.5 py-1 text-xs font-bold tabular-nums ${tone}`}>{item.match_percentage.toFixed(0)}% Match</span><Link to={`/jobs?job=${encodeURIComponent(item.opportunity_id)}`} className="text-[11px] font-semibold text-emerald-800">Inspect ↗</Link></div></article>;})}</div>}
        </section>
      )}
\n      {isStudent && studentInsights && (
        <section className="grid grid-cols-1 items-stretch gap-5 lg:grid-cols-12" aria-label="Student data science insights">
          <article className="liquid-glass-card flex min-w-0 flex-col overflow-hidden p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-start justify-between gap-3 border-b border-white/55 pb-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Griffin quality trajectory</p>
                <h2 className="mt-1 text-base font-semibold text-slate-900">Rubric strengths & growth</h2>
                <p className="mt-1 text-[11px] leading-5 text-slate-600">Latest scored version against {studentInsights.griffin.cohort_benchmark.scope} benchmark.</p>
              </div>
              <span className="shrink-0 rounded-full border border-white/80 bg-white/70 px-2.5 py-1.5 text-[10px] font-semibold tabular-nums text-slate-700">
                {studentInsights.griffin.version_delta === null ? "First scored version" : (studentInsights.griffin.version_delta >= 0 ? "+" : "") + studentInsights.griffin.version_delta + " pts"}
              </span>
            </div>
            <div className="mt-3 h-[260px] min-w-0">
              {studentInsights.griffin.rubric_dimensions.some(item => item.score !== null) ? (
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={studentInsights.griffin.rubric_dimensions.map(item => ({dimension:item.dimension,latest:item.score,benchmark:studentInsights.griffin.cohort_benchmark.dimensions[item.dimension] ?? null}))} margin={{top:12,right:22,bottom:8,left:22}}>
                    <PolarGrid stroke="#CBD5E1" />
                    <PolarAngleAxis dataKey="dimension" tick={{fontSize:10,fill:"#475569"}} />
                    <PolarRadiusAxis domain={[0,100]} tick={{fontSize:9,fill:"#94A3B8"}} />
                    <Radar name="Latest version" dataKey="latest" stroke="#0D9488" fill="#2DD4BF" fillOpacity={0.28} strokeWidth={2.5} />
                    <Radar name="Benchmark" dataKey="benchmark" stroke="#D97706" fill="#FBBF24" fillOpacity={0.13} strokeWidth={1.8} />
                    <Tooltip content={<GlassTooltip/>}/>
                  </RadarChart>
                </ResponsiveContainer>
              ) : (
                <div className="flex h-full items-center justify-center rounded-xl border border-dashed border-slate-200 text-center text-xs text-slate-500">No persisted rubric dimension scores yet.</div>
              )}
            </div>
            <div className="mt-auto rounded-xl border border-white/65 bg-white/35 p-3">
              <p className="text-xs leading-5 text-slate-700">{studentInsights.griffin.recommendation}</p>
              <p className="mt-2 text-[10px] font-medium text-slate-500">{studentInsights.griffin.cohort_benchmark.sample_size} scored evaluation(s) in benchmark.</p>
            </div>
          </article>

          <article className="liquid-glass-card flex min-w-0 flex-col p-4 sm:p-5 lg:col-span-7">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/55 pb-3">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Learning operations telemetry</p>
                <h2 className="mt-1 text-base font-semibold text-slate-900">Logging cadence & application conversion</h2>
                <p className="mt-1 text-[11px] text-slate-600">A quick view of consistency and application outcomes.</p>
              </div>
              <span className="shrink-0 rounded-full border border-white/80 bg-white/70 px-3 py-1.5 text-[10px] font-semibold tabular-nums text-slate-700">Consistency {studentInsights.logging_consistency.consistency_score}/100</span>
            </div>

            <div className="mt-4 grid min-w-0 grid-cols-1 gap-3 xl:grid-cols-2">
              <div className="liquid-glass-recessed min-w-0 rounded-2xl p-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Weekly cadence</p>
                  <span className="text-[10px] text-slate-500">{studentInsights.logging_consistency.current_streak_days} day streak</span>
                </div>
                <div className="mt-2 h-[175px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={studentInsights.logging_consistency.weekday_distribution} margin={{top:8,right:4,left:-22,bottom:0}}>
                      <CartesianGrid stroke="#D8E3E8" vertical={false}/>
                      <XAxis dataKey="day" tick={{fontSize:9,fill:"#64748b"}} axisLine={false} tickLine={false}/>
                      <YAxis allowDecimals={false} tick={{fontSize:9,fill:"#94a3b8"}} axisLine={false} tickLine={false}/>
                      <Tooltip content={<GlassTooltip/>}/>
                      <Bar dataKey="count" name="Submitted logs" fill="#0D9488" radius={[6,6,0,0]} maxBarSize={34}/>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="mt-1 text-[10px] leading-4 text-slate-600">{Math.round(studentInsights.logging_consistency.rolling_14_day_ratio*100)}% of the last 14 days had a submitted log.</p>
              </div>

              <div className="liquid-glass-recessed min-w-0 rounded-2xl p-3">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-600">Stage conversion</p>
                  <span className="text-[9px] text-slate-500">Conversion rate</span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
                  {([
                    {label:"Kairos · Applied → Interview",value:studentInsights.applications.kairos.applied_to_interview_rate,count:studentInsights.applications.kairos.applied},
                    {label:"Kairos · Interview → Offer",value:studentInsights.applications.kairos.interview_to_offer_rate,count:studentInsights.applications.kairos.interviews},
                    {label:"External · Applied → Interview",value:studentInsights.applications.external.applied_to_interview_rate,count:studentInsights.applications.external.applied},
                    {label:"External · Interview → Offer",value:studentInsights.applications.external.interview_to_offer_rate,count:studentInsights.applications.external.interviews}
                  ]).map(item => (
                    <div key={item.label} className="rounded-xl border border-white/75 bg-white/55 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <p className="min-w-0 text-[10px] font-medium text-slate-600">{item.label}</p>
                        <strong className="shrink-0 text-sm tabular-nums text-slate-900">{item.value === null ? "—" : item.value + "%"}</strong>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-200/70">
                        <div className="h-full rounded-full bg-teal-600" style={{width:item.value === null ? "0%" : Math.max(0,Math.min(100,item.value)) + "%"}}/>
                      </div>
                      <p className="mt-1 text-[9px] text-slate-500">Based on {item.count} preceding-stage record(s)</p>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-amber-800">Next best action</p>
                <p className="mt-1 text-xs leading-5 text-amber-950">{studentInsights.applications.next_best_action}</p>
              </div>
              <div className="rounded-xl border border-slate-200/70 bg-white/55 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Hours forecast</p>
                <p className="mt-1 text-xs leading-5 text-slate-700">{studentInsights.hours_pace.reason}</p>
                <p className="mt-1 text-[10px] text-slate-500">Observed activity: {studentInsights.hours_pace.activity_logs_per_week} distinct log days/week.</p>
              </div>
            </div>
          </article>
        </section>
      )}
      {isFaculty && facultyInsights && (
        <section className="space-y-4" aria-label="Detailed faculty cohort performance">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
            {[
              ["Assigned mentees",facultyInsights.cohort_health_summary?.total_active_mentees??facultyInsights.cohort_size],
              ["Thriving",facultyInsights.cohort_health_summary?.thriving??"—"],
              ["Needs attention",facultyInsights.cohort_health_summary?.needs_attention??"—"],
              ["Cohort report quality",facultyInsights.cohort_health_summary?.average_report_quality==null?"—":facultyInsights.cohort_health_summary.average_report_quality+"/100"],
              ["Pending faculty reviews",summary?.pending_weekly_reviews??"—"]
            ].map(([label,value])=><div key={String(label)} className="liquid-glass-card p-4"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">{value}</p><p className="mt-1 text-[10px] text-slate-500">From active assigned mentees only</p></div>)}
          </div>
          <div className="liquid-glass-card p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-2"><div><h3 className="text-base font-semibold">Student performance comparison</h3><p className="mt-1 text-xs text-slate-500">Click a student's bar to open their full dossier. Students needing support appear first.</p></div><span className="text-[10px] text-slate-500">Hours progress and Griffin score /100</span></div><div className="mt-3 h-[320px]"><ResponsiveContainer width="100%" height="100%"><BarChart layout="vertical" data={facultyComparisonRows} margin={{top:8,right:18,left:12,bottom:4}} onClick={state=>{const index=(state as unknown as {activeTooltipIndex?:number}|null)?.activeTooltipIndex;const selected=typeof index==="number"?facultyComparisonRows[index]:undefined;if(selected)setSelectedMenteeId(selected.student_id);}}><CartesianGrid stroke={chartGrid} horizontal={false}/><XAxis type="number" domain={[0,100]} tick={{fontSize:9,fill:chartInk}}/><YAxis type="category" dataKey="display_name" width={105} tick={{fontSize:9,fill:chartInk}}/><Tooltip content={<GlassTooltip/>}/><Bar dataKey="hours_pct" name="Hours progress (%)" fill="#2563EB" radius={[0,5,5,0]} maxBarSize={18} cursor="pointer"/><Bar dataKey="latest_griffin_score" name="Griffin quality (/100)" fill="#D97706" radius={[0,5,5,0]} maxBarSize={18} cursor="pointer"/></BarChart></ResponsiveContainer></div><p className="mt-2 text-[10px] text-slate-500">Hours percentage uses the illustrative 40-hour weekly reference until an institution target exists.</p></div>
          <div className="liquid-glass-card p-4 sm:p-5"><h3 className="text-base font-semibold">Weekly cohort progress</h3><p className="mt-1 text-xs text-slate-500">Log sign-off, Griffin quality and faculty review completion across observed weeks.</p><div className="mt-3 h-[280px]"><ResponsiveContainer width="100%" height="100%"><AreaChart data={facultyInsights.weekly_cohort_progress??[]}><CartesianGrid stroke={chartGrid} vertical={false}/><XAxis dataKey="week_label" tick={{fontSize:10,fill:chartInk}}/><YAxis domain={[0,100]} tick={{fontSize:10,fill:chartInk}}/><Tooltip content={<GlassTooltip/>}/><Area dataKey="log_approval_pct" name="Log approval rate" stroke="#059669" fill="#059669" fillOpacity={0.12} connectNulls/><Area dataKey="avg_griffin_quality" name="Average Griffin quality" stroke="#7C3AED" fill="#7C3AED" fillOpacity={0.1} connectNulls/><Line dataKey="mentor_review_completion_pct" name="Faculty review completion" stroke={AMBER} connectNulls/></AreaChart></ResponsiveContainer></div></div>
          <div className="liquid-glass-card overflow-hidden"><div className="border-b border-white/60 px-4 py-3"><h3 className="text-base font-semibold">Mentee performance & quality matrix</h3><p className="mt-1 text-xs text-slate-500">Select a mentee to inspect profile, ratings and coaching actions.</p></div><div className="overflow-x-auto"><table className="w-full min-w-[1000px] text-left text-xs"><thead><tr className="border-b border-white/60 text-[10px] uppercase tracking-wide text-slate-500"><th className="px-4 py-3">Mentee</th><th>Hours progress</th><th>Log quality</th><th>Griffin</th><th>3-way ratings</th><th>Status & reason</th><th className="pr-4">Action</th></tr></thead><tbody>{(facultyInsights.mentee_detailed_matrix??[]).map(item=><tr key={item.student_id} className="border-b border-white/50 align-top"><td className="px-4 py-3"><button type="button" onClick={()=>setSelectedMenteeId(item.student_id)} className="font-semibold text-slate-900 hover:text-blue-700 hover:underline">{item.student_name}</button><p className="mt-1 text-[10px] text-slate-500">{item.student_number??"Student ID "+item.student_id} · {item.company_name??"No active internship"}</p></td><td className="py-3 tabular-nums"><span>{item.hours_pct===null?item.hours_logged.toFixed(1)+" h · target not set":item.hours_logged.toFixed(1)+" / "+item.target_hours+" h"}</span>{item.hours_pct!==null&&<div className="mt-1 h-1.5 w-24 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600" style={{width:Math.max(0,Math.min(100,item.hours_pct))+"%"}}/></div>}</td><td className="py-3 tabular-nums">{item.approved_logs_pct===null?"—":item.approved_logs_pct+"%"}</td><td className="py-3 tabular-nums">{item.latest_griffin_score===null?"—":item.latest_griffin_score+"/100"}{item.griffin_delta!==null&&<p className="text-[10px] text-slate-500">{item.griffin_delta>0?"+":""}{item.griffin_delta} pts</p>}</td><td className="py-3 tabular-nums"><p>Self {item.student_self_rating??"—"}</p><p>Industry {item.industry_mentor_rating??"—"}</p><p>Faculty {item.faculty_rating??"—"}</p></td><td className="py-3"><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-semibold">{item.status_badge}</span><p className="mt-1 max-w-[250px] whitespace-normal text-[10px] text-slate-600">{item.plain_reason}</p></td><td className="py-3 pr-4"><button type="button" onClick={()=>setSelectedMenteeId(item.student_id)} className="rounded-lg bg-slate-900 px-3 py-2 text-[10px] font-semibold text-white">Inspect profile</button><Link to={"/faculty/mentees/"+item.student_id} className="mt-1 block text-[10px] font-semibold text-blue-700">Write review ↗</Link><p className="mt-1 max-w-[150px] whitespace-normal text-[10px] text-slate-500">{item.next_recommended_action}</p></td></tr>)}</tbody></table>{!(facultyInsights.mentee_detailed_matrix??[]).length&&<p className="p-6 text-center text-xs text-slate-500">No active assigned mentees in this institution.</p>}</div></div>
        </section>
      )}
      {isFaculty&&facultyInsights&&<section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12" aria-label="Faculty data science insights">
        <article className="liquid-glass-card p-4 sm:p-5 lg:col-span-7"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Early-warning model</p><h2 className="mt-1 text-base font-semibold text-slate-900">Mentee risk matrix</h2><p className="mt-1 text-[11px] text-slate-500">Weighted deterministic score from available logs, reviews and Griffin outcomes.</p></div><span className="rounded-full border border-white/80 bg-white/70 px-2.5 py-1 text-[10px] font-semibold text-slate-700">{facultyInsights.cohort_size} assigned mentees</span></div>
          <div className="mt-4 space-y-2">{facultyInsights.risk_matrix.map(item=><div key={item.student_id} className="liquid-glass-highlight rounded-xl p-3"><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><button type="button" onClick={()=>setSelectedMenteeId(item.student_id)} className="truncate text-left text-xs font-semibold text-slate-900 hover:text-blue-700 hover:underline">{item.student_name}</button><p className="mt-1 text-[10px] text-slate-500">{item.risk_drivers.join(" · ")}</p></div><div className="flex shrink-0 items-center gap-2"><div className="text-right"><p className="text-lg font-bold tabular-nums text-slate-900">{Math.round(item.risk_score)}</p><p className="text-[9px] uppercase tracking-wide text-slate-400">Risk / 100</p></div><span className={"rounded-full px-2.5 py-1 text-[9px] font-bold "+(item.risk_tier==="High Attention"?"bg-rose-100 text-rose-800":item.risk_tier==="Watchlist"?"bg-amber-100 text-amber-800":"bg-emerald-100 text-emerald-800")}>{item.risk_tier}</span><Link to={"/faculty/mentees/"+item.student_id} className="rounded-lg border border-white/90 bg-white/75 px-2.5 py-2 text-[10px] font-semibold text-slate-800">Open Review ↗</Link></div></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200/70"><div className={"h-full rounded-full "+(item.risk_tier==="High Attention"?"bg-rose-500":item.risk_tier==="Watchlist"?"bg-amber-500":"bg-emerald-500")} style={{width:item.risk_score+"%"}}/></div></div>)}{!facultyInsights.risk_matrix.length&&<p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">No active assigned mentees in this institution.</p>}</div>
        </article>
        <article className="liquid-glass-card p-4 sm:p-5 lg:col-span-5"><div className="flex items-start justify-between gap-2"><div><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">Cohort relationship</p><h2 className="mt-1 text-base font-semibold text-slate-900">Log consistency vs Griffin</h2></div><span className="rounded-full border border-white/80 bg-white/70 px-2.5 py-1 text-[10px] font-semibold tabular-nums text-slate-700">r = {facultyInsights.engagement_griffin_correlation.pearson_r===null?"—":(facultyInsights.engagement_griffin_correlation.pearson_r>=0?"+":"")+facultyInsights.engagement_griffin_correlation.pearson_r}</span></div>
          <div className="mt-3 h-[285px]"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{top:12,right:12,left:-12,bottom:4}}><CartesianGrid stroke={chartGrid}/><XAxis type="number" dataKey="x" name="Log consistency" unit="%" domain={[0,100]} tick={{fontSize:9,fill:"#64748b"}}/><YAxis type="number" dataKey="y" name="Griffin score" domain={[0,100]} tick={{fontSize:9,fill:"#64748b"}}/><ZAxis range={[65,65]}/><Tooltip content={<GlassTooltip/>}/><Scatter name="Assigned mentees" data={facultyInsights.risk_matrix.filter(item=>item.latest_griffin_score!==null).map(item=>({x:item.log_consistency_percent,y:item.latest_griffin_score,name:item.student_name}))} fill="#2563EB"/></ScatterChart></ResponsiveContainer></div>
          <p className="text-[10px] text-slate-500">Pearson sample: {facultyInsights.engagement_griffin_correlation.sample_size}. Correlation is descriptive, not causal.</p>
          <div className="mt-3 rounded-xl border border-slate-200/70 bg-white/55 p-3"><p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Review turnaround forecast</p><p className="mt-1 text-sm font-semibold tabular-nums text-slate-900">{facultyInsights.review_workload.average_turnaround_hours===null?"No completed review timings":facultyInsights.review_workload.average_turnaround_hours+" hours average"}</p><p className="mt-1 text-[10px] text-slate-500">{facultyInsights.review_workload.weekly_review_load_next_14_days} forecast review(s) over 14 days.</p></div>
        </article>
        {facultyInsights.feedback_divergence.length>0&&<article className="lg:col-span-12 rounded-2xl border border-amber-200/70 bg-amber-50/70 p-4"><p className="text-[10px] font-bold uppercase tracking-[0.12em] text-amber-800">3-way feedback alignment alerts</p><div className="mt-2 flex flex-wrap gap-2">{facultyInsights.feedback_divergence.map((item,index)=><div key={item.student_id+"-"+item.week_number+"-"+index} className="rounded-xl border border-amber-200 bg-white/65 px-3 py-2 text-xs text-amber-950"><strong>{item.student_name}</strong> {item.direction} their performance by {Math.abs(item.difference).toFixed(1)} points (self {item.student_self_rating.toFixed(1)} · industry {item.industry_mentor_rating.toFixed(1)}).</div>)}</div></article>}
      </section>}
      <section className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
        {visible.pipeline&&<LiquidGlassCard as="article" className="min-w-0 self-start p-4 lg:col-span-6"><div className="flex flex-wrap items-start justify-between gap-3"><div><h2 className="text-base font-semibold text-slate-900">{isStudent?"Application pipeline & stage distribution":isFaculty?"Supervision activity distribution":"Institution operations pipeline"}</h2><p className="mt-1 text-xs text-slate-500">Choose a stage to focus the stage queue.</p></div>{stageFilter&&<button type="button" onClick={()=>setStageFilter(null)} className="text-xs font-semibold text-rose-700">Clear filter</button>}</div>
          {hasPipeline||usePipelineSample?<div className="mt-3 grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,1.25fr)_minmax(150px,.85fr)]">
             <div className="liquid-glass-recessed h-[300px] min-w-0 rounded-2xl p-2"><ResponsiveContainer width="100%" height="100%"><BarChart data={usePipelineSample?SAMPLE_PIPELINE:filteredPipeline} onClick={state=>{const label=state?.activeLabel;if(typeof label==="string")setStageFilter(current=>current===label?null:label);}} margin={{top:16,right:8,left:-14,bottom:4}}><CartesianGrid stroke={chartGrid} vertical={false}/><XAxis dataKey="stage" tick={{fontSize:10,fill:chartInk}} axisLine={false} tickLine={false}/><YAxis allowDecimals={false} tick={{fontSize:10,fill:chartInk}} axisLine={false} tickLine={false}/><Tooltip content={<GlassTooltip/>}/><Bar dataKey="count" name="Records" radius={[8,8,0,0]} maxBarSize={42}>{(usePipelineSample?SAMPLE_PIPELINE:filteredPipeline).map((_,index)=><Cell key={index} fill={STAGE_PALETTE[index%STAGE_PALETTE.length]}/>)}</Bar></BarChart></ResponsiveContainer></div>
             <div className="liquid-glass-recessed h-[300px] min-w-0 rounded-2xl p-2"><p className="px-2 pt-2 text-[10px] font-bold uppercase tracking-wider text-slate-500">Stage mix</p><ResponsiveContainer width="100%" height="88%"><PieChart><Pie data={usePipelineSample?SAMPLE_PIPELINE:filteredPipeline} dataKey="count" nameKey="stage" cx="50%" cy="48%" innerRadius="48%" outerRadius="72%" paddingAngle={2} stroke="#FFFFFF" strokeWidth={2}>{(usePipelineSample?SAMPLE_PIPELINE:filteredPipeline).map((item,index)=><Cell key={item.stage} fill={STAGE_PALETTE[index%STAGE_PALETTE.length]}/>)}</Pie><Tooltip content={<GlassTooltip/>}/></PieChart></ResponsiveContainer><div className="flex flex-wrap justify-center gap-x-2 gap-y-1 px-1">{(usePipelineSample?SAMPLE_PIPELINE:filteredPipeline).map((item,index)=><span key={item.stage} className="inline-flex items-center gap-1 text-[9px] text-slate-600"><i className="size-1.5 rounded-full" style={{background:STAGE_PALETTE[index%STAGE_PALETTE.length]}}/>{item.stage}</span>)}</div></div>
           </div>:<div className="mt-3 flex h-[265px] items-center justify-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-500"><div className="text-center"><p>No stage records are available yet.</p><button type="button" onClick={()=>setPreviewPipeline(true)} className="mt-2 font-semibold text-blue-700">Preview sample pipeline</button></div></div>}
          <p className="mt-1 text-[10px] text-slate-400">{stageFilter?"Filtered to "+stageFilter:"Click any bar to filter the pipeline."}</p>
        </LiquidGlassCard>}
        {visible.queue&&<LiquidGlassCard as="article" className="min-w-0 p-4 lg:col-span-6"><div className="flex items-center justify-between gap-3"><div><h2 className="text-base font-semibold text-slate-900">Live action queue & module telemetry</h2><p className="mt-1 text-xs text-slate-500">Role-scoped next steps and recent activity.</p></div><ShieldCheck className="size-5 text-emerald-700"/></div>
          <div className="mt-4 flex flex-wrap gap-1 border-b border-slate-200 pb-2">{(["Action Required","Recent Reports & Griffin","3-Way Weekly Feedback"] as const).map(item=><button type="button" key={item} onClick={()=>setTab(item)} aria-pressed={tab===item} className={"rounded-lg px-2.5 py-1.5 text-[10px] font-semibold "+(tab===item?"liquid-glass-highlight text-slate-900":"text-slate-600 hover:bg-white/40")}>{item}</button>)}</div>
          <div className="mt-3 space-y-2">{activeQueue.map(item=><Link key={item.title} to={item.to} className="liquid-glass-highlight flex items-center justify-between gap-3 rounded-xl p-3 transition"><span className="min-w-0"><span className="block text-xs font-semibold text-slate-800">{item.title}</span><span className="mt-1 block text-[11px] text-slate-500">{item.detail}</span></span><span className="liquid-glass-highlight shrink-0 rounded-lg px-2.5 py-1.5 text-[10px] font-semibold text-slate-800">{item.action} ↗</span></Link>)}</div>
          {isStudent&&<div className="mt-4 border-t border-slate-100 pt-3"><div className="mb-2 flex items-center justify-between"><p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">External application reminders</p><Link to="/student/external-applications" className="text-[10px] font-semibold text-blue-700">View all ↗</Link></div>{externalDueReminders.slice(0,3).map(reminder=><div key={reminder.id} className="mb-2 flex items-center gap-2 rounded-xl border border-white/80 bg-white/50 p-2.5"><div className="min-w-0 flex-1"><p className="truncate text-[11px] font-semibold text-slate-700">{reminder.title}</p><p className="text-[10px] text-slate-400">{new Date(reminder.remind_at).toLocaleDateString()}</p></div><button type="button" onClick={()=>void apiRequest("/student/external-applications/reminders/"+reminder.id,{method:"PATCH",body:JSON.stringify({is_completed:true})}).then(()=>void load()).catch(cause=>setError(cause instanceof Error?cause.message:"Reminder update failed."))} className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-800">Complete</button></div>)}{externalDueReminders.length===0&&<p className="text-[11px] text-slate-400">No external follow-ups due in the next 14 days.</p>}</div>}<div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3">{[{label:"Logs",value:logs?.length??"—"},{label:"Reports",value:reports?.length??"—"},{label:"Reviews",value:feedback?.length??"—"}].map(item=><div key={item.label} className="rounded-lg bg-slate-50 px-2 py-2"><p className="text-[9px] font-semibold uppercase tracking-wide text-slate-400">{item.label}</p><p className="mt-0.5 text-sm font-semibold tabular-nums text-slate-700">{item.value}</p></div>)}</div>
        </LiquidGlassCard>}
      </section>
      {isFaculty&&<section className={surface+" overflow-hidden"}><div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3"><div><h2 className="text-sm font-semibold">Assigned mentees supervision</h2><p className="mt-0.5 text-[11px] text-slate-500">Live faculty roster and per-mentee progress</p></div><Link to="/faculty/progress" className="text-xs font-semibold text-blue-700">Open roster ↗</Link></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead><tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><th className="px-4 py-3">Mentee</th><th className="px-4 py-3">Placement</th><th className="px-4 py-3">Log completion</th><th className="px-4 py-3">Pending reviews</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody>{(mentees??[]).map(item=><tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-4 py-3 font-semibold text-slate-800"><button type="button" onClick={()=>setSelectedMenteeId(Number(item.id))} className="text-left hover:text-blue-700 hover:underline">{item.name??item.student_name??"Assigned mentee"}</button></td><td className="px-4 py-3 text-slate-600">{item.internship_status??item.status??"Assigned"}</td><td className="px-4 py-3"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{width:String(Math.max(0,Math.min(100,Number(item.log_completion_rate)||0)))+"%"}}/></div></td><td className="px-4 py-3 tabular-nums">{item.pending_weekly_feedback_count??"—"}</td><td className="px-4 py-3 text-right"><Link to={"/faculty/mentees/"+item.id} className="font-semibold text-blue-700">Review Mentee</Link></td></tr>)}</tbody></table>{!mentees?.length&&<p className="px-4 py-7 text-center text-xs text-slate-500">No assigned mentees returned by the supervision API.</p>}</div></section>}
      {selectedMenteeId!==null&&<StudentProfilePopupModal studentId={selectedMenteeId} onClose={()=>setSelectedMenteeId(null)} onOpenWorkspace={()=>{window.location.assign("/faculty/mentees/"+selectedMenteeId);}}/>}
      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-slate-400"><span>KAIROS v2 · {role==="student"?"Student analytics":role==="faculty"?"Faculty supervision":"Institution operations"}</span><span>{DEMO_MODE&&role!=="admin"?"Illustrative TypeScript dataset · not saved to backend":busy?"Syncing connected modules":"Metrics reflect currently available authorized records"}</span></footer>
    </div>
  </main>;
}
