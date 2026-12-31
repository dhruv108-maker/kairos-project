import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import {
  Activity, ArrowUpRight, Award, BriefcaseBusiness,
  ChevronDown, FileCheck2, GraduationCap, RefreshCw,
  ShieldCheck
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
import { formatPerformanceHours } from "@/views/dashboards/modern/performanceDisplay";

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
type ComprehensiveMetrics = IndividualPerformanceData & {
  student_level?: { level:number; label:string; xp_points:number; next_level_threshold:number; progress_pct:number };
  experience_score?: number;
  experience_breakdown?: { projects:number; certifications:number; internship_participations:number; verified_naac_records:number; naac_criteria:string[] };
  learner_tier?: string;
  complete_profile?: { student_number:string; department:string; programme:string|null; semester:number; cgpa:number|null; abc_id:string|null; aadhaar_verified:boolean; skills:string[]; projects_count:number; certifications_count:number; resume_verified:boolean; linkedin_url:string|null; github_url:string|null; portfolio_url:string|null; bio:string|null; profile_completeness_pct:number };
  all_applications?: Array<{id:string;source:string;company:string;role:string;country:string|null;status:string;applied_date:string|null;deadline:string|null}>;
  application_status_counts?: Record<string,number>;
  cohort_avg_series?: Array<{week:string;avg_overall:number;avg_internship:number;avg_experience:number}>;
};
type FacultyComprehensive = { collective_mentees_summary:{total_mentees:number;avg_performance:number;avg_experience:number;avg_internship_quality:number;level_distribution:Record<string,number>}; collective_mentees_graph:Array<{student_id:number;student_name:string;student_number:string;overall_performance:number;skill_score:number;profile_score:number;internship_score:number;experience_score:number;student_level:string;total_applications:number;active_offers:number;logged_hours:number}>; collective_weekly_trend:Array<{week_label:string;avg_overall_performance:number;avg_internship_quality:number;avg_experience_score:number}>; mentees_full_cards:ComprehensiveMetrics[] };
type PerformanceResponse = IndividualPerformanceData & {
  collective?: CollectivePerformanceData;
  collective_benchmark?: CollectivePerformanceData["collective_weekly_trend"];
  report_versions?: Array<{version:number;label:string;date:string|null;score:number;sort_timestamp?:number}>;
  weekly_logs?: Array<{week:string;hours:number}>;
  hours_completed?: number;
};

type Period = "30 days" | "6 months" | "12 months";
type Tab = "Action Required" | "Recent Reports & Griffin" | "3-Way Weekly Feedback";
type TrendPoint = { period: string; primary: number; secondary: number; dateKey: string };
type QueueItem = { title: string; detail: string; to: string; action: string };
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
  const [facultyInsights,setFacultyInsights]=useState<FacultyDS|null>(null);
  const [studentPerformance,setStudentPerformance]=useState<PerformanceResponse|null>(null);
  const [comprehensive,setComprehensive]=useState<ComprehensiveMetrics|null>(null);
  const [facultyComprehensive,setFacultyComprehensive]=useState<FacultyComprehensive|null>(null);
  const [collectivePerformance,setCollectivePerformance]=useState<CollectivePerformanceData|null>(null);
  const [busy,setBusy]=useState(true);
  const [refreshing,setRefreshing]=useState(false);
  const [error,setError]=useState("");
  const [range,setRange]=useState<Period>("6 months");
  const [showPrimary,setShowPrimary]=useState(true);
  const [showSecondary,setShowSecondary]=useState(true);
  const [tab,setTab]=useState<Tab>("Action Required");
  const [stageFilter,setStageFilter]=useState<string|null>(null);
  const [previewPipeline,setPreviewPipeline]=useState(false);
  const [personalize,setPersonalize]=useState(false);
  const [visible,setVisible]=useState({kpis:true,trends:true,pipeline:true,queue:true});
  const [kpiVisibility,setKpiVisibility]=useState<Record<string,boolean>>({});
  const [selectedMenteeId,setSelectedMenteeId]=useState<number|null>(null);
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
        setExternalDueReminders(studentDemoData.externalDueReminders);setFacultyInsights(null);setStudentPerformance(null);setComprehensive(null);setFacultyComprehensive(null);setCollectivePerformance(null);
      }else{
        setSummary(facultyDemoData.summary);setMentees(facultyDemoData.mentees);setReports(facultyDemoData.reports);
        setLogs(facultyDemoData.logs);setFeedback(facultyDemoData.feedback);setApplications(null);setPlacements(null);
        setResults(null);setExternalAppCount(null);setExternalDueReminders([]);setFacultyInsights(facultyDemoData.insights);setStudentPerformance(null);setComprehensive(null);setFacultyComprehensive(null);setCollectivePerformance(null);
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
        const [overview,a,r,l,p,s,feedbackList,externalApps,externalReminderData,performanceData,comprehensiveData]=await Promise.all([
          getRoleDashboard(account) as Promise<Summary>,
          optional<{items:Row[]}>("/modules/applications/tracker/me"),
          optional<{items:Row[]}>("/reports/me"),
          optional<{items:Row[]}>("/modules/internships/work-logs/me"),
          optional<{items:Row[]}>("/modules/internships/placements/me"),
          optional<{items:Row[]}>("/academic-results/me"),
          optional<FeedbackParticipationList>("/internship-feedback/participations"),
          optional<ExternalAppSummary>("/student/external-applications"),
          optional<ExternalReminderSummary>("/student/external-applications/reminders/upcoming"),
          optional<ComprehensiveMetrics>("/student/comprehensive-dashboard")
        ]);
        const weeklyFeedback=await feedbackRows(feedbackList);
        setSummary(overview??null);setApplications(a?.items??null);setReports(r?.items??null);setLogs(l?.items??null);
        setPlacements(p?.items??null);setResults(s?.items??null);setFeedback(weeklyFeedback);setMentees(null);
        setExternalAppCount(externalApps?.items.length??null);setExternalDueReminders(externalReminderData?.items??[]);setFacultyInsights(null);setStudentPerformance(performanceData??null);setComprehensive(comprehensiveData??null);setFacultyComprehensive(null);setCollectivePerformance(performanceData?.collective??null);
      } else if(isFaculty) {
        const [dashboard,reportData,logData,feedbackList,dsData,collectiveData,comprehensiveData]=await Promise.all([
          optional<FacultyDashboardPayload>("/faculty/dashboard"),
          optional<{items:Row[]}>("/reports/faculty/me"),
          optional<{items:Row[]}>("/modules/internships/work-logs/supervised"),
          optional<FeedbackParticipationList>("/internship-feedback/participations"),
          optional<FacultyDS>("/analytics/faculty/ds-insights"),
          optional<FacultyComprehensive>("/faculty/comprehensive-dashboard")
        ]);
        const weeklyFeedback=await feedbackRows(feedbackList);
        setSummary(dashboard?.kpis??null);setMentees(dashboard?.mentees??null);setReports(reportData?.items??null);
        setLogs(logData?.items??null);setFeedback(weeklyFeedback);setApplications(null);setPlacements(null);setResults(null);setExternalAppCount(null);setExternalDueReminders([]);setFacultyInsights(dsData);setStudentPerformance(null);setComprehensive(null);setFacultyComprehensive(comprehensiveData??null);setCollectivePerformance(collectiveData??null);
      } else {
        const [overview,placementData,reportData,collectiveData]=await Promise.all([
          getRoleDashboard(account) as Promise<Summary>,
          optional<{items:Row[]}>("/modules/internships/placements/pending-confirmation"),
          optional<{items:Row[]}>("/reports"),
          optional<CollectivePerformanceData>("/analytics/performance/collective")
        ]);
        setSummary(overview??null);setApplications(null);setLogs(null);setFeedback(null);setMentees(null);
        setPlacements(placementData?.items??null);setReports(reportData?.items??null);setResults(null);setExternalAppCount(null);setExternalDueReminders([]);setFacultyInsights(null);setStudentPerformance(null);setCollectivePerformance(collectiveData??null);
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
  const hasPipeline = pipeline.some(item => item.count > 0);
  const usePipelineSample = previewPipeline && !hasPipeline;
  const filteredPipeline = pipeline.filter(item => !stageFilter || item.stage === stageFilter);

  const submittedLogs=logs===null?"—":String(logs.filter(row=>["SUBMITTED","INDUSTRY_REVIEWED","REVIEWED"].includes(status(row))).length);
  const pendingReviews=isFaculty
    ? summary?.pending_weekly_reviews==null?"—":String(summary.pending_weekly_reviews)
    : feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="student_self"&&["DRAFT","RETURNED"].includes(status(row))).length);
  const selfFeedbackCount=feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="student_self").length);
  const facultyFeedbackCount=feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="faculty_mentor").length);
  const industryFeedbackCount=feedback===null?"—":String(feedback.filter(row=>row.reviewer_type==="industry_mentor").length);
  const griffinScore=results?.[0]?.total_score==null?"—":String(results[0].total_score);
  const pendingMentorships=summary?.pending_mentorships==null?"—":String(summary.pending_mentorships);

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
    {label:"SKILL SCORE (25%)",value:isStudent?(performance?.pillars.skill_score.toFixed(1)??"—"):(cohort?.avg_skill_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.verified_skill_count} verified · ${performance.metrics.applied_skill_count} applied · Top-5 match ${performance.metrics.top_job_match_average.toFixed(1)}%`:`Verified and applied skills · ${signedDelta(monthDelta("avg_skill"))}`,icon:Award,href:isStudent?"/student/profile":"/faculty/progress"},
    {label:"PROFILE & ACADEMICS (20%)",value:isStudent?(performance?.pillars.profile_score.toFixed(1)??"—"):(cohort?.avg_profile_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.profile_completeness_pct}% complete · CGPA ${performance.metrics.cgpa??"—"}`:`Profile and academic readiness · ${signedDelta(monthDelta("avg_profile"))}`,icon:GraduationCap,href:isStudent?"/student/profile":"/institution/dashboard"},
    {label:"INTERNSHIP EXECUTION (35%)",value:isStudent?(performance?.pillars.internship_score.toFixed(1)??"—"):(cohort?.avg_internship_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.logged_hours.toFixed(1)} h logged · ${performance.metrics.approved_logs}/${performance.metrics.total_submitted_logs} industry sign-offs · Griffin ${performance.metrics.griffin_quality_score.toFixed(1)}`:`Execution and review quality · ${signedDelta(monthDelta("avg_internship"))}`,icon:BriefcaseBusiness,href:isStudent?"/internships/during":"/faculty/progress"},
    {label:"EXPERIENCE & PORTFOLIO (20%)",value:isStudent?(performance?.pillars.experience_score.toFixed(1)??"—"):(cohort?.avg_experience_score.toFixed(1)??"—"),note:isStudent&&performance?`${performance.metrics.verified_portfolio_items} projects/certs · ${performance.metrics.verified_naac_records} NAAC proofs · ${performance.metrics.progressed_applications} applications`:`Verified progression · ${signedDelta(monthDelta("avg_experience"))}`,icon:FileCheck2,href:isStudent?"/student/profile":"/institution/dashboard"}
  ];

  const [clock,setClock]=useState(()=>new Date());
  useEffect(()=>{const timer=window.setInterval(()=>setClock(new Date()),60000);return()=>window.clearInterval(timer);},[]);
  const greeting=clock.getHours()<12?"Good morning":clock.getHours()<17?"Good afternoon":"Good evening";
  const greetingMark=clock.getHours()<12?" ☀":"";
  const queue:QueueItem[]=isFaculty?[
    {title:"Review assigned mentees",detail:(mentees?.length??0)+" mentee records",to:"/faculty/progress",action:"Review Mentees"},
    {title:"Submit outstanding weekly feedback",detail:pendingReviews+" pending review record(s)",to:"/internships/feedback",action:"Submit Reviews"},
    {title:"Open report evaluation queue",detail:(reports?.length??0)+" report record(s)",to:"/faculty/progress",action:"Review Reports"}
  ]:[
    {title:"Confirm pending internship placements",detail:pendingMentorships+" placements waiting for a faculty supervisor",to:"/institution/operations",action:"Assign Primary Mentor"},
    {title:"Review institution reports",detail:reports===null?"Report data unavailable":reports.length+" available report record(s)",to:"/institution/operations",action:"Review Reports"},
    {title:"Inspect institution audit trail",detail:"View administrative event history",to:"/institution/operations",action:"Open Audit Trail"}
  ];
  const activeQueue:QueueItem[] = tab === "Action Required"
    ? queue
    : tab === "Recent Reports & Griffin"
      ? [
          {title:"Review recent reports",detail:reports===null?"Report data unavailable":reports.length+" report record(s) available",to:isFaculty?"/faculty/progress":"/institution/operations",action:"Review Reports"},
          {title:"Inspect Griffin evaluations",detail:results!==null?results.length+" evaluation record(s)":(summary?.griffin_evaluations??0)+" evaluation(s) recorded",to:"/griffin/core",action:"Open Griffin"}
        ]
      : [
          {title:"Review 3-way weekly feedback",detail:feedback===null?"Feedback data unavailable":feedback.length+" feedback record(s) available",to:"/internships/feedback",action:"Open Feedback"},
          {title:"Check pending mentor reviews",detail:pendingReviews+" pending review record(s)",to:isFaculty?"/faculty/progress":"/internships/feedback",action:"Review Queue"}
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
      {visible.kpis&&<section aria-label="Key performance indicators" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">{kpis.filter(metric=>kpiVisibility[metric.label]!==false).map(metric=><KpiCard key={metric.label} metric={metric}/>)}</section>}

      {isStudent ? (
        <section className="space-y-4" aria-label="Student performance overview">
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <article className="liquid-glass-card min-w-0 rounded-2xl p-4 shadow-[0_12px_36px_rgba(15,23,42,.06)] backdrop-blur-[14px] sm:p-5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Graph 1 · 4 measurable pillars</p>
                  <h2 className="mt-1 text-base font-semibold text-slate-950">Student Performance Breakdown</h2>
                  <p className="mt-1 text-xs text-slate-600">Your score compared with the cohort average. Each bar is scored from 0 to 100.</p>
                </div>
                {performance&&<div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-right">
                  <p className="text-[9px] font-bold uppercase tracking-wide text-emerald-800">Overall performance</p>
                  <p className="text-xl font-bold tabular-nums text-emerald-950">{performance.overall_performance_score.toFixed(1)} / 100</p>
                  <p className="text-[10px] font-medium text-emerald-800">{performance.data_coverage.partial_score_basis?.length ? "Based on "+performance.data_coverage.partial_score_basis.map(item=>String(item).replace(/_/g," ")).join(" & ") : "No performance evidence yet"}</p>
                </div>}
              </div>
              {performance ? (
                <div className="mt-4 h-[295px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart layout="vertical" data={[
                      {pillar:"Skills & Match",score:performance.pillars.skill_score,cohort:performance.cohort_avg_pillars.skill_score},
                      {pillar:"Profile & Academics",score:performance.pillars.profile_score,cohort:performance.cohort_avg_pillars.profile_score},
                      {pillar:"Internship & Logs",score:performance.pillars.internship_score,cohort:performance.cohort_avg_pillars.internship_score},
                      {pillar:"Reports & Griffin AI",score:performance.metrics.griffin_quality_score,cohort:performance.cohort_avg_pillars.internship_score}
                    ]} margin={{top:8,right:24,left:12,bottom:4}} barCategoryGap={22}>
                      <CartesianGrid stroke={chartGrid} horizontal={false}/>
                      <XAxis type="number" domain={[0,100]} tick={{fontSize:10,fill:chartInk}}/>
                      <YAxis type="category" dataKey="pillar" width={130} tick={{fontSize:10,fill:chartInk}}/>
                      <Tooltip content={<GlassTooltip/>}/>
                      <Bar dataKey="score" name="Your score" fill="#2563EB" radius={[0,8,8,0]} maxBarSize={25}/>
                      <Bar dataKey="cohort" name="Cohort average" fill="#CBD5E1" radius={[0,8,8,0]} maxBarSize={25}/>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : <p className="mt-6 rounded-xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">Performance data is not available right now. Refresh to retry.</p>}
              {performance&&<div className="mt-3 rounded-xl border border-blue-200/70 bg-blue-50/60 p-3">
                <p className="text-[10px] font-bold uppercase tracking-wide text-blue-900">Fastest way to improve</p>
                <p className="mt-1 text-xs leading-5 text-blue-950">{performance.weakest_pillar==="Internship Execution" ? "Log your first internship week to strengthen the Internship & Logs pillar." : performance.actionable_boost_tip}</p>
              </div>}
            </article>

            <article className="liquid-glass-card min-w-0 rounded-2xl p-4 shadow-[0_12px_36px_rgba(15,23,42,.06)] backdrop-blur-[14px] sm:p-5">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-[.14em] text-slate-500">Graph 2 · Report quality & work progress</p>
                <h2 className="mt-1 text-base font-semibold text-slate-950">Report Quality & Weekly Internship Progress</h2>
                <p className="mt-1 text-xs text-slate-600">Persisted Griffin report versions and submitted weekly work hours.</p>
              </div>
              {performance && (performance.report_versions?.length ?? 0)>0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {performance.report_versions?.slice(-3).map(version=><div key={version.version} className="rounded-xl border border-violet-200/70 bg-violet-50/70 px-3 py-2">
                    <p className="text-[9px] font-bold uppercase tracking-wide text-violet-800">Report {version.label}</p>
                    <p className="text-xl font-bold tabular-nums text-violet-950">{version.score.toFixed(1)}<span className="text-xs">/100</span></p>
                  </div>)}
                </div>
              )}
              {performance && (performance.weekly_logs?.length ?? 0)>0 && (performance.report_versions?.some(version=>version.date) ?? false) ? (
                <div className="mt-3 h-[245px] min-w-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={[
                      ...(performance.weekly_logs??[]).map(log=>({week:log.week,sort_timestamp:new Date(log.week+"T00:00:00").getTime(),hours:log.hours,score:null as number|null})),
                      ...(performance.report_versions??[]).filter(version=>version.date).map(version=>({week:version.date as string,sort_timestamp:version.sort_timestamp ?? version.version,hours:null as number|null,score:version.score}))
                    ].sort((a,b)=>a.sort_timestamp-b.sort_timestamp)} margin={{top:10,right:12,left:0,bottom:4}}>
                      <CartesianGrid stroke={chartGrid} vertical={false}/>
                      <XAxis dataKey="week" tick={{fontSize:9,fill:chartInk}} tickFormatter={value=>String(value).length>8?String(value).slice(5):String(value)}/>
                      <YAxis yAxisId="hours" domain={[0,40]} tick={{fontSize:9,fill:chartInk}} label={{value:"hrs",angle:-90,position:"insideLeft",fontSize:9}}/>
                      <YAxis yAxisId="score" orientation="right" domain={[0,100]} tick={{fontSize:9,fill:chartInk}}/>
                      <Tooltip content={<GlassTooltip/>}/>
                      <Bar yAxisId="hours" dataKey="hours" name="Logged hours" fill="#0D9488" radius={[5,5,0,0]}/>
                      <Line yAxisId="score" dataKey="score" name="Griffin report score" stroke="#7C3AED" strokeWidth={2.5} dot={{r:4}} connectNulls/>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="flex min-h-[210px] flex-col justify-between rounded-xl border border-violet-200/70 bg-violet-50/55 p-4">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wide text-violet-800">Latest Griffin report</p>
                      <p className="mt-2 text-3xl font-bold tabular-nums text-violet-950">{performance?.report_versions?.slice(-1)[0]?.score.toFixed(1) ?? performance?.metrics.griffin_quality_score.toFixed(1) ?? "—"}<span className="text-sm">/100</span></p>
                      {performance?.report_versions?.slice(-1)[0]&&<p className="mt-1 text-[10px] text-violet-800">Report {performance.report_versions.slice(-1)[0].label}</p>}
                    </div>
                    <Link to="/griffin/core" className="text-xs font-semibold text-violet-900">Inspect report versions ↗</Link>
                  </div>
                  <div className="flex min-h-[210px] flex-col justify-between rounded-xl border border-dashed border-slate-300 bg-white/30 p-4">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">No daily work logs recorded yet</p>
                      <p className="mt-1 text-xs leading-5 text-slate-600">Your Griffin report remains visible. Add your first work log to begin the weekly progress line.</p>
                    </div>
                    <Link to="/participation" className="inline-flex w-fit rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white">+ Log Today’s Work ↗</Link>
                  </div>
                </div>
              )}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/70 pt-3 text-xs text-slate-600">
                <span>{formatPerformanceHours(performance?.hours_completed ?? performance?.metrics.hours_completed ?? performance?.metrics.logged_hours)} recorded</span>
                <Link to="/participation" className="font-semibold text-blue-700">Open participation ↗</Link>
              </div>
            </article>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <article className="liquid-glass-card min-w-0 rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Opportunities</p><h2 className="text-base font-semibold text-slate-950">Top 5 Job Recommendations</h2></div><Link to="/jobs" className="text-xs font-semibold text-blue-700">Browse all ↗</Link></div>
              {jobRecommendationsError&&<p role="alert" className="text-xs text-amber-800">{jobRecommendationsError}</p>}
              {jobRecommendationsLoading?<p className="text-xs text-slate-500">Loading recommendations…</p>:jobRecommendations.length===0?<p className="text-xs text-slate-500">Complete your skill profile to unlock relevant opportunities.</p>:<div className="space-y-2">
                {jobRecommendations.slice(0,5).map(item=><div key={item.opportunity_id} className="rounded-xl border border-white/65 bg-white/35 p-3">
                  <div className="flex items-center justify-between gap-2"><p className="truncate text-xs font-semibold text-slate-900">{item.title}</p><span className="shrink-0 text-xs font-bold tabular-nums text-emerald-800">{item.match_percentage.toFixed(0)}% Match</span></div>
                  <p className="mt-1 truncate text-[10px] text-slate-600">{item.company_name} · {item.location}</p>
                  <div className="mt-2 flex flex-wrap gap-1">{item.exact_matched_skills.slice(0,2).map(skill=><span key={skill.required} className="rounded-md bg-emerald-100 px-2 py-1 text-[9px] text-emerald-900">{skill.required} ✓</span>)}{item.semantic_matched_skills.slice(0,2).map(skill=><span key={skill.required} className="rounded-md bg-blue-50 px-2 py-1 text-[9px] text-blue-900">✦ {skill.matched_via} → {skill.required}</span>)}</div>
                </div>)}
              </div>}
            </article>
            <article className="liquid-glass-card min-w-0 rounded-2xl p-4 sm:p-5">
              <div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Follow-ups</p><h2 className="text-base font-semibold text-slate-950">External Applications & Due Reminders</h2></div><Link to="/student/external-applications" className="text-xs font-semibold text-blue-700">Manage ↗</Link></div>
              <p className="mb-3 text-[11px] text-slate-600">{externalAppCount ?? 0} tracked application(s) · {externalDueReminders.length} due reminder(s)</p>
              {externalDueReminders.slice(0,4).map(reminder=><div key={reminder.id} className="mb-2 flex items-center gap-2 rounded-xl border border-white/65 bg-white/35 p-2.5"><div className="min-w-0 flex-1"><p className="truncate text-xs font-semibold text-slate-800">{reminder.title}</p><p className="text-[10px] text-slate-500">{new Date(reminder.remind_at).toLocaleDateString()}</p></div><button type="button" onClick={()=>void apiRequest("/student/external-applications/reminders/"+reminder.id,{method:"PATCH",body:JSON.stringify({is_completed:true})}).then(()=>void load()).catch(cause=>setError(cause instanceof Error?cause.message:"Reminder update failed."))} className="rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[10px] font-semibold text-emerald-800">Complete</button></div>)}
              {externalDueReminders.length===0&&<p className="text-xs text-slate-500">No due reminders.</p>}
            </article>
          </div>
        </section>
      ) : null}

            {!isStudent && collectivePerformance && <CollectivePerformanceSection data={collectivePerformance} title={isFaculty ? "Assigned mentee cohort performance" : "Institute-wide student performance"} />}
      {isStudent&&comprehensive&&<section className="grid gap-4" aria-label="Unified student performance">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
          {[["OVERALL PERFORMANCE",comprehensive.overall_performance_score.toFixed(1)+"/100"],["STUDENT LEVEL",comprehensive.student_level?.label??"Level 1 • Foundation"],["EXPERIENCE SCORE",(comprehensive.experience_score??0).toFixed(1)+"/100"],["PROFILE & SKILLS",(Math.round((comprehensive.pillars.profile_score+comprehensive.pillars.skill_score)/2)).toFixed(0)+"/100"],["ACTIVE APPLICATIONS",String((comprehensive.all_applications??[]).filter(item=>!["Rejected","Offer"].includes(item.status)).length)]].map(([label,value])=><article key={label} className="liquid-glass-card rounded-2xl p-4"><p className="text-[9px] font-bold tracking-wider text-slate-500">{label}</p><p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{value}</p></article>)}
        </div>
        <div className="grid gap-4 xl:grid-cols-2"><IndividualPerformanceChart data={comprehensive} title="My performance vs cohort benchmark"/>
          <article className="liquid-glass-card rounded-2xl p-4"><h3 className="text-sm font-semibold text-slate-900">Level progression & experience</h3><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full rounded-full bg-blue-600" style={{width:(comprehensive.student_level?.progress_pct??0)+"%"}}/></div><p className="mt-2 text-xs text-slate-600">{comprehensive.student_level?.xp_points??0} XP · Next level threshold {comprehensive.student_level?.next_level_threshold??0}</p><div className="mt-4 grid grid-cols-2 gap-2 text-xs">{Object.entries(comprehensive.experience_breakdown??{}).filter(([key])=>key!=="naac_criteria").map(([key,value])=><div key={key} className="rounded-xl bg-white/35 p-3"><p className="text-slate-500">{key.replaceAll("_"," ")}</p><p className="mt-1 text-lg font-semibold tabular-nums text-slate-900">{String(value)}</p></div>)}</div><p className="mt-3 text-xs text-slate-600">Learner tier: <strong>{comprehensive.learner_tier??"standard"}</strong></p></article></div>
        <div className="grid gap-4 xl:grid-cols-2"><article className="liquid-glass-card rounded-2xl p-4"><h3 className="text-sm font-semibold text-slate-900">Complete profile</h3><div className="mt-3 grid grid-cols-2 gap-2 text-xs">{Object.entries(comprehensive.complete_profile??{}).filter(([key,value])=>key!=="bio"&&key!=="skills"&&value!==null&&typeof value!=="object").map(([key,value])=><p key={key} className="rounded-lg bg-white/35 p-2"><span className="block text-[10px] capitalize text-slate-500">{key.replaceAll("_"," ")}</span><strong className="break-words text-slate-800">{typeof value==="boolean"?(value?"Verified":"Pending"):String(value)}</strong></p>)}</div><p className="mt-3 text-xs text-slate-600">Skills: {(comprehensive.complete_profile?.skills??[]).join(", ")||"No skills added yet"}</p></article>
          <article className="liquid-glass-card rounded-2xl p-4"><h3 className="text-sm font-semibold text-slate-900">Kairos & external applications</h3><div className="mt-3 max-h-72 space-y-2 overflow-auto">{(comprehensive.all_applications??[]).map(app=><div key={app.id} className="flex items-start justify-between gap-3 rounded-xl bg-white/35 p-3"><div><p className="text-xs font-semibold text-slate-900">{app.company}</p><p className="text-[11px] text-slate-600">{app.role} · {app.source==="external"?"External / Foreign":"Kairos"}</p><p className="text-[10px] text-slate-500">{app.country??app.applied_date??"Date not recorded"}</p></div><span className="rounded-full bg-blue-50 px-2 py-1 text-[10px] font-semibold text-blue-800">{app.status}</span></div>)}{(comprehensive.all_applications??[]).length===0&&<p className="text-xs text-slate-500">No applications recorded yet.</p>}</div></article></div>
      </section>}
      {isFaculty&&facultyComprehensive&&<section className="grid gap-4" aria-label="Assigned mentee performance">
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">{[["ASSIGNED MENTEES",facultyComprehensive.collective_mentees_summary.total_mentees],["COLLECTIVE PERFORMANCE",facultyComprehensive.collective_mentees_summary.avg_performance.toFixed(1)+"/100"],["AVG EXPERIENCE SCORE",facultyComprehensive.collective_mentees_summary.avg_experience.toFixed(1)+"/100"],["TOTAL APPLICATIONS",facultyComprehensive.collective_mentees_graph.reduce((n,item)=>n+item.total_applications,0)],["INDUSTRY READY",facultyComprehensive.collective_mentees_summary.level_distribution.L3+facultyComprehensive.collective_mentees_summary.level_distribution.L4]].map(([label,value])=><article key={String(label)} className="liquid-glass-card rounded-2xl p-4"><p className="text-[9px] font-bold tracking-wider text-slate-500">{label}</p><p className="mt-2 text-xl font-bold tabular-nums text-slate-900">{value}</p></article>)}</div>
        <article className="liquid-glass-card rounded-2xl p-4"><h3 className="text-sm font-semibold text-slate-900">Collective mentee performance</h3><div className="mt-4 h-72"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={facultyComprehensive.collective_mentees_graph} onClick={event=>{const row=event?.activePayload?.[0]?.payload as {student_id?:number}|undefined;if(row?.student_id)setSelectedMenteeId(row.student_id);}}><CartesianGrid strokeDasharray="3 3" stroke={chartGrid}/><XAxis dataKey="student_number" tick={{fill:chartInk,fontSize:10}}/><YAxis domain={[0,100]} tick={{fill:chartInk,fontSize:10}}/><Tooltip/><Bar dataKey="overall_performance" name="Overall" fill="#2563EB" radius={[5,5,0,0]}/><Line dataKey="internship_score" name="Internship quality" stroke="#0D9488" strokeWidth={2}/><Line dataKey="experience_score" name="Experience" stroke="#D97706" strokeWidth={2}/></ComposedChart></ResponsiveContainer></div><div className="mt-3 flex flex-wrap gap-2">{facultyComprehensive.collective_mentees_graph.map(item=><button key={item.student_id} type="button" onClick={()=>setSelectedMenteeId(item.student_id)} className={"rounded-full border px-3 py-2 text-xs font-semibold "+(selectedMenteeId===item.student_id?"border-blue-500 bg-blue-50 text-blue-800":"border-white/60 bg-white/35 text-slate-700")}>{item.student_name}</button>)}</div></article>
      </section>}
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
      {!isStudent && (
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
  
      )}
      {isFaculty&&<section className={surface+" overflow-hidden"}><div className="flex items-center justify-between border-b border-slate-200/80 px-4 py-3"><div><h2 className="text-sm font-semibold">Assigned mentees supervision</h2><p className="mt-0.5 text-[11px] text-slate-500">Live faculty roster and per-mentee progress</p></div><Link to="/faculty/progress" className="text-xs font-semibold text-blue-700">Open roster ↗</Link></div><div className="overflow-x-auto"><table className="w-full min-w-[720px] text-left text-xs"><thead><tr className="border-b border-slate-100 text-[10px] uppercase tracking-wide text-slate-400"><th className="px-4 py-3">Mentee</th><th className="px-4 py-3">Placement</th><th className="px-4 py-3">Log completion</th><th className="px-4 py-3">Pending reviews</th><th className="px-4 py-3 text-right">Action</th></tr></thead><tbody>{(mentees??[]).map(item=><tr key={item.id} className="border-b border-slate-100 last:border-0"><td className="px-4 py-3 font-semibold text-slate-800"><button type="button" onClick={()=>setSelectedMenteeId(Number(item.id))} className="text-left hover:text-blue-700 hover:underline">{item.name??item.student_name??"Assigned mentee"}</button></td><td className="px-4 py-3 text-slate-600">{item.internship_status??item.status??"Assigned"}</td><td className="px-4 py-3"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-600" style={{width:String(Math.max(0,Math.min(100,Number(item.log_completion_rate)||0)))+"%"}}/></div></td><td className="px-4 py-3 tabular-nums">{item.pending_weekly_feedback_count??"—"}</td><td className="px-4 py-3 text-right"><Link to={"/faculty/mentees/"+item.id} className="font-semibold text-blue-700">Review Mentee</Link></td></tr>)}</tbody></table>{!mentees?.length&&<p className="px-4 py-7 text-center text-xs text-slate-500">No assigned mentees returned by the supervision API.</p>}</div></section>}
      {isFaculty&&selectedMenteeId!==null&&facultyComprehensive&&(()=>{const mentee=facultyComprehensive.mentees_full_cards.find(item=>item.student_id===selectedMenteeId);if(!mentee)return null;return <section className="liquid-glass-card mt-4 rounded-2xl p-4" aria-label="Selected mentee comprehensive performance"><div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-widest text-slate-500">Mentee inspector</p><h2 className="text-base font-semibold text-slate-900">{mentee.student_name}</h2><p className="text-xs text-slate-600">{mentee.student_level?.label??"Level 1 • Foundation"} · {mentee.overall_performance_score.toFixed(1)}/100 · {mentee.experience_score?.toFixed(1)??"0.0"} XP score</p></div><button type="button" onClick={()=>setSelectedMenteeId(null)} className="rounded-lg border border-white/80 bg-white/60 px-3 py-2 text-xs font-semibold text-slate-700">Close</button></div><div className="mt-4"><IndividualPerformanceChart data={mentee} title="Selected mentee performance trajectory" compact/></div><div className="mt-4 grid gap-3 xl:grid-cols-2"><article className="rounded-xl border border-white/70 bg-white/30 p-3"><h3 className="text-xs font-semibold text-slate-900">Profile snapshot</h3><p className="mt-2 text-[11px] text-slate-700">CGPA: {mentee.complete_profile?.cgpa??"Not recorded"} · ABC ID: {mentee.complete_profile?.abc_id??"Not recorded"} · Resume: {mentee.complete_profile?.resume_verified?"SHA-256 verified":"Not verified"}</p><p className="mt-2 text-[11px] text-slate-700">Skills: {(mentee.complete_profile?.skills??[]).join(", ")||"No skills added"}</p><p className="mt-1 text-[11px] text-slate-700">Projects: {mentee.complete_profile?.projects_count??0} · Certifications: {mentee.complete_profile?.certifications_count??0}</p></article><article className="rounded-xl border border-white/70 bg-white/30 p-3"><h3 className="text-xs font-semibold text-slate-900">Internship applications</h3><div className="mt-2 max-h-48 space-y-2 overflow-auto">{(mentee.all_applications??[]).map(app=><div key={app.id} className="flex justify-between gap-2 text-[11px]"><span className="min-w-0"><strong>{app.company}</strong><span className="block text-slate-600">{app.role} · {app.source==="external"?"External / Foreign":"Kairos"}</span></span><span className="shrink-0 rounded-full bg-blue-50 px-2 py-1 text-blue-800">{app.status}</span></div>)}{(mentee.all_applications??[]).length===0&&<p className="text-xs text-slate-500">No applications recorded.</p>}</div></article></div><button type="button" onClick={()=>window.location.assign("/faculty/mentees/"+selectedMenteeId)} className="mt-4 rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white">Open Full Supervision Workspace ↗</button></section>;})()}
      {selectedMenteeId!==null&&<StudentProfilePopupModal studentId={selectedMenteeId} onClose={()=>setSelectedMenteeId(null)} onOpenWorkspace={()=>{window.location.assign("/faculty/mentees/"+selectedMenteeId);}}/>}
      <footer className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-slate-400"><span>KAIROS v2 · {role==="student"?"Student analytics":role==="faculty"?"Faculty supervision":"Institution operations"}</span><span>{DEMO_MODE&&role!=="admin"?"Illustrative TypeScript dataset · not saved to backend":busy?"Syncing connected modules":"Metrics reflect currently available authorized records"}</span></footer>
    </div>
  </main>;
}
