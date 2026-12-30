import type { Row, Summary, StudentDS, FacultyDS } from "@/types/dashboardDemo";

export const studentDemoData: {
  summary: Summary;
  applications: Row[];
  reports: Row[];
  logs: Row[];
  placements: Row[];
  results: Row[];
  feedback: Row[];
  externalAppCount: number;
  externalDueReminders: Array<{id:string;title:string;remind_at:string;is_completed:boolean}>;
  insights: StudentDS;
} = {
  summary: { portfolio: { completeness: { percentage: 86 } }, internships: { applications: 14, placements: 2 }, active_internships: 1 },
  applications: [
    {id:"app-01",status:"APPLIED",name:"Tata Technologies",created_at:"2026-12-02T10:00:00Z"},
    {id:"app-02",status:"SHORTLISTED",name:"Bosch Global Software",created_at:"2026-12-05T10:00:00Z"},
    {id:"app-03",status:"INTERVIEW",name:"Larsen & Toubro",created_at:"2026-12-08T10:00:00Z"},
    {id:"app-04",status:"SELECTED",name:"Tech Mahindra",created_at:"2026-12-12T10:00:00Z"},
    {id:"app-05",status:"ACTIVE",name:"TCS Research",created_at:"2026-12-18T10:00:00Z"},
    {id:"app-06",status:"APPLIED",name:"Siemens Digital",created_at:"2026-12-20T10:00:00Z"}
  ],
  reports: [
    {id:"rep-01",status:"SUBMITTED",created_at:"2026-12-06T10:00:00Z"},
    {id:"rep-02",status:"REVIEWED",created_at:"2026-12-14T10:00:00Z"},
    {id:"rep-03",status:"SUBMITTED",created_at:"2026-12-22T10:00:00Z"}
  ],
  logs: [
    {id:"log-01",status:"SUBMITTED",work_date:"2026-12-01"},
    {id:"log-02",status:"SUBMITTED",work_date:"2026-12-03"},
    {id:"log-03",status:"REVIEWED",work_date:"2026-12-05"},
    {id:"log-04",status:"SUBMITTED",work_date:"2026-12-08"},
    {id:"log-05",status:"SUBMITTED",work_date:"2026-12-10"},
    {id:"log-06",status:"REVIEWED",work_date:"2026-12-12"},
    {id:"log-07",status:"SUBMITTED",work_date:"2026-12-15"},
    {id:"log-08",status:"SUBMITTED",work_date:"2026-12-18"},
    {id:"log-09",status:"SUBMITTED",work_date:"2026-12-21"},
    {id:"log-10",status:"REVIEWED",work_date:"2026-12-24"}
  ],
  placements: [{id:"pl-01",status:"ACTIVE",participation_title:"Product Engineering Intern"}],
  results: [{id:"griffin-01",total_score:84.6,status:"PUBLISHED"}],
  feedback: [
    {id:"fb-01",reviewer_type:"student_self",status:"SUBMITTED",created_at:"2026-12-07T10:00:00Z"},
    {id:"fb-02",reviewer_type:"faculty_mentor",status:"SUBMITTED",created_at:"2026-12-08T10:00:00Z"},
    {id:"fb-03",reviewer_type:"industry_mentor",status:"SUBMITTED",created_at:"2026-12-09T10:00:00Z"},
    {id:"fb-04",reviewer_type:"student_self",status:"DRAFT",created_at:"2026-12-21T10:00:00Z"}
  ],
  externalAppCount: 5,
  externalDueReminders: [
    {id:"rem-01",title:"Follow up · Siemens Digital",remind_at:"2027-01-02T09:00:00Z",is_completed:false},
    {id:"rem-02",title:"Prepare · Bosch interview",remind_at:"2027-01-04T11:00:00Z",is_completed:false}
  ],
  insights: {
    hours_pace:{available:true,reason:"You are on track to complete the 240-hour internship target by the planned end date.",activity_logs_per_week:4.8,avg_hours_per_week:22.5,projected_end_hours:246,required_target_hours:240,pace_status:"on_track",recommended_daily_hours:4.5},
    logging_consistency:{consistency_score:88,rolling_14_day_ratio:.86,current_streak_days:5,weekday_distribution:[{day:"Mon",count:5,intensity:80},{day:"Tue",count:4,intensity:65},{day:"Wed",count:5,intensity:80},{day:"Thu",count:4,intensity:65},{day:"Fri",count:5,intensity:80},{day:"Sat",count:2,intensity:35},{day:"Sun",count:1,intensity:20}]},
    applications:{kairos:{applied:14,interviews:6,offers:3,applied_to_interview_rate:42.9,interview_to_offer_rate:50},external:{applied:5,interviews:2,offers:1,applied_to_interview_rate:40,interview_to_offer_rate:50},median_response_turnaround_days:8,next_best_action:"Prepare concise project-impact stories for the upcoming technical interview and follow up on the two applications due this week."},
    griffin:{trajectory:[{version:1,score:72},{version:2,score:78},{version:3,score:84.6}],version_delta:6.6,rubric_dimensions:[{dimension:"Technical",score:88},{dimension:"Communication",score:82},{dimension:"Problem solving",score:86},{dimension:"Documentation",score:79},{dimension:"Ownership",score:84}],cohort_benchmark:{scope:"Engineering cohort",sample_size:42,dimensions:{Technical:78,Communication:76,"Problem solving":77,Documentation:74,Ownership:75}},lowest_dimension:{dimension:"Documentation",score:79},recommendation:"Strong technical progress. Improve design notes and evidence-based documentation to lift the next Griffin review."}
  }
};

const mentees = [
  {id:2101,student_id:2101,name:"Aarav Mehta",student_name:"Aarav Mehta",status:"ACTIVE",internship_status:"Active · Product Engineering",log_completion_rate:94,pending_weekly_feedback_count:0},
  {id:2102,student_id:2102,name:"Ananya Shah",student_name:"Ananya Shah",status:"ACTIVE",internship_status:"Active · Data Analytics",log_completion_rate:72,pending_weekly_feedback_count:2},
  {id:2103,student_id:2103,name:"Rohan Patel",student_name:"Rohan Patel",status:"ACTIVE",internship_status:"Active · Embedded Systems",log_completion_rate:58,pending_weekly_feedback_count:3},
  {id:2104,student_id:2104,name:"Ishita Desai",student_name:"Ishita Desai",status:"ACTIVE",internship_status:"Active · UX Research",log_completion_rate:88,pending_weekly_feedback_count:1},
  {id:2105,student_id:2105,name:"Kabir Joshi",student_name:"Kabir Joshi",status:"ACTIVE",internship_status:"Active · Cloud Engineering",log_completion_rate:41,pending_weekly_feedback_count:4},
  {id:2106,student_id:2106,name:"Mira Trivedi",student_name:"Mira Trivedi",status:"ACTIVE",internship_status:"Active · Cybersecurity",log_completion_rate:97,pending_weekly_feedback_count:0}
];

export const facultyDemoData: {
  summary: Summary;
  mentees: Row[];
  reports: Row[];
  logs: Row[];
  feedback: Row[];
  insights: FacultyDS;
} = {
  summary:{active_mentees:6,active_mentorships:6,active_internships:6,pending_weekly_reviews:10,reports_ready_for_review:4,latest_griffin_average:81.7},
  mentees,
  reports:[{id:"fr-01",status:"SUBMITTED",created_at:"2026-12-05T10:00:00Z"},{id:"fr-02",status:"SUBMITTED",created_at:"2026-12-12T10:00:00Z"},{id:"fr-03",status:"REVIEWED",created_at:"2026-12-18T10:00:00Z"},{id:"fr-04",status:"SUBMITTED",created_at:"2026-12-24T10:00:00Z"}],
  logs:Array.from({length:22},(_,index)=>({id:"faculty-log-"+index,status:index%5===0?"REVIEWED":"SUBMITTED",work_date:new Date(2026,11,1+index).toISOString().slice(0,10)})),
  feedback:[
    ...mentees.map((item,index)=>({id:"self-"+item.id,student_id:item.id,reviewer_type:"student_self",status:"SUBMITTED",created_at:"2026-12-10T10:00:00Z"})),
    ...mentees.slice(0,4).map(item=>({id:"faculty-"+item.id,student_id:item.id,reviewer_type:"faculty_mentor",status:"SUBMITTED",created_at:"2026-12-12T10:00:00Z"})),
    ...mentees.slice(0,5).map(item=>({id:"industry-"+item.id,student_id:item.id,reviewer_type:"industry_mentor",status:"SUBMITTED",created_at:"2026-12-13T10:00:00Z"}))
  ],
  insights:{
    cohort_size:6,
    risk_matrix:[
      {student_id:2101,student_name:"Aarav Mehta",risk_score:12,risk_tier:"Healthy",risk_drivers:["Consistent logs","Strong Griffin trajectory"],log_consistency_percent:94,latest_griffin_score:91},
      {student_id:2102,student_name:"Ananya Shah",risk_score:38,risk_tier:"Watchlist",risk_drivers:["Two reviews pending","Logging cadence dipped"],log_consistency_percent:72,latest_griffin_score:84},
      {student_id:2103,student_name:"Rohan Patel",risk_score:61,risk_tier:"High Attention",risk_drivers:["Three reviews pending","Low weekly log consistency"],log_consistency_percent:58,latest_griffin_score:76},
      {student_id:2104,student_name:"Ishita Desai",risk_score:25,risk_tier:"Healthy",risk_drivers:["One review pending","Good engagement"],log_consistency_percent:88,latest_griffin_score:87},
      {student_id:2105,student_name:"Kabir Joshi",risk_score:78,risk_tier:"High Attention",risk_drivers:["Four reviews pending","Missed activity window"],log_consistency_percent:41,latest_griffin_score:68},
      {student_id:2106,student_name:"Mira Trivedi",risk_score:9,risk_tier:"Healthy",risk_drivers:["Excellent log consistency","All reviews current"],log_consistency_percent:97,latest_griffin_score:94}
    ],
    engagement_griffin_correlation:{pearson_r:.82,sample_size:6,bins:[{consistency_band:"0–49%",count:1,average_griffin_score:68},{consistency_band:"50–69%",count:1,average_griffin_score:76},{consistency_band:"70–89%",count:2,average_griffin_score:85.5},{consistency_band:"90–100%",count:2,average_griffin_score:92.5}]},
    feedback_divergence:[
      {student_id:2103,student_name:"Rohan Patel",week_number:5,student_self_rating:91,faculty_mentor_rating:72,industry_mentor_rating:69,difference:22,direction:"overestimates"},
      {student_id:2105,student_name:"Kabir Joshi",week_number:5,student_self_rating:86,faculty_mentor_rating:64,industry_mentor_rating:61,difference:25,direction:"overestimates"}
    ],
    review_workload:{average_turnaround_hours:19.4,weekly_review_load_next_14_days:17,turnaround_sample_size:28}
  }
};
