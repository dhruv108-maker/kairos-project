"""Faculty mentor dashboard and supervision endpoints."""
from datetime import datetime, timezone
from decimal import Decimal
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, func
from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.models.academic import Account, FacultyProfile, Student, StudentProfile, Department, School, Programme
from app.models.institutions import InstitutionMembership
from app.models.mentorship import FacultyStudentMentorship
from app.models.internship import InternshipParticipation, InternshipWorkLog, InternshipWeeklyFeedback, IndustryMentorAssignment
from app.models.evaluation import ReportVersion, ReportSubmission, GriffinEvaluation, GriffinEvaluationAttempt, GriffinResultSnapshot
from app.models.storage import StorageFile
from app.modules.audit.service import AuditService
router=APIRouter(prefix="/faculty",tags=["faculty-supervision"])
def guard(t):
 if t.role not in {"FACULTY","FACULTY_MENTOR"} and not t.is_platform_admin: raise HTTPException(403,"Faculty mentor access required")
async def require_faculty_supervision_role(db, account):
 roles = {role.upper() for role in await account_roles(db, str(account.id))}
 if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}):
  raise HTTPException(status_code=403, detail="Faculty supervision access required")
async def faculty(db,a,t):
 guard(t); p=await db.scalar(select(FacultyProfile).join(InstitutionMembership,InstitutionMembership.account_id==FacultyProfile.account_id).where(FacultyProfile.account_id==a.id,InstitutionMembership.institution_id==t.institution_id,InstitutionMembership.role.in_({"FACULTY","FACULTY_MENTOR"}),InstitutionMembership.status=="ACTIVE"))
 if p is None: raise HTTPException(403,"Active faculty membership required")
 return p
async def mentee(db,fid,sid,tid):
 ok=await db.scalar(select(FacultyStudentMentorship.id).where(FacultyStudentMentorship.institution_id==tid,FacultyStudentMentorship.faculty_id==fid,FacultyStudentMentorship.student_id==sid,FacultyStudentMentorship.is_active.is_(True)))
 if not ok: raise HTTPException(404,"Active assigned mentee not found")
 row=(await db.execute(select(Student,StudentProfile,Account).join(StudentProfile,StudentProfile.student_id==Student.id).join(Account,Account.id==Student.account_id).join(Department,Department.id==StudentProfile.department_id).join(School,School.id==Department.school_id).where(Student.id==sid,School.institution_id==tid))).first()
 if not row: raise HTTPException(404,"Mentee not found")
 return row
async def summary(db,s,p,a,tid):
 ps=(await db.scalars(select(InternshipParticipation).where(InternshipParticipation.institution_id==tid,InternshipParticipation.student_id==p.id,InternshipParticipation.status=="active"))).all(); ids=[x.id for x in ps]
 total=await db.scalar(select(func.count(InternshipWorkLog.id)).where(InternshipWorkLog.participation_id.in_(ids))) if ids else 0
 done=await db.scalar(select(func.count(InternshipWorkLog.id)).where(InternshipWorkLog.participation_id.in_(ids),InternshipWorkLog.status.in_(["SUBMITTED","INDUSTRY_REVIEWED","REVIEWED"]))) if ids else 0
 pending=await db.scalar(select(func.count(InternshipWeeklyFeedback.id)).where(InternshipWeeklyFeedback.institution_id==tid,InternshipWeeklyFeedback.participation_id.in_(ids),InternshipWeeklyFeedback.reviewer_type=="faculty_mentor",InternshipWeeklyFeedback.status!="submitted")) if ids else 0
 mentor=await db.scalar(select(Account.full_name).join(IndustryMentorAssignment,IndustryMentorAssignment.mentor_account_id==Account.id).where(IndustryMentorAssignment.institution_id==tid,IndustryMentorAssignment.participation_id.in_(ids),IndustryMentorAssignment.is_active.is_(True)).limit(1)) if ids else None
 return {"id":s.id,"student_profile_id":p.id,"student_number":s.student_number,"name":a.full_name,"email":a.email,"department":await db.scalar(select(Department.name).where(Department.id==p.department_id)) if p.department_id else None,"programme":await db.scalar(select(Programme.name).where(Programme.id==p.programme_id)) if p.programme_id else None,"internship_status":"active" if ps else "none","participations":[{"id":x.id,"title":x.title,"status":x.status,"starts_on":x.starts_on.isoformat(),"ends_on":x.ends_on.isoformat()} for x in ps],"industry_mentor_name":mentor,"log_completion_rate":round(done*100/total,1) if total else 0,"pending_weekly_feedback_count":pending}
@router.get("/dashboard")
async def dashboard(account:CurrentAccount,db:DbSession,tenant:TenantContextDep):
 await require_faculty_supervision_role(db, account)
 f=await faculty(db,account,tenant); rows=(await db.execute(select(Student,StudentProfile,Account).join(FacultyStudentMentorship,FacultyStudentMentorship.student_id==Student.id).join(StudentProfile,StudentProfile.student_id==Student.id).join(Account,Account.id==Student.account_id).join(Department,Department.id==StudentProfile.department_id).join(School,School.id==Department.school_id).where(FacultyStudentMentorship.institution_id==tenant.institution_id,FacultyStudentMentorship.faculty_id==f.id,FacultyStudentMentorship.is_active.is_(True),School.institution_id==tenant.institution_id))).all(); items=[await summary(db,*r,tenant.institution_id) for r in rows]; pending=sum(x["pending_weekly_feedback_count"] for x in items)
 actions=[{"type":"weekly_review","student_id":x["id"],"student_name":x["name"],"count":x["pending_weekly_feedback_count"],"priority":"high"} for x in items if x["pending_weekly_feedback_count"]]
 return {"faculty":{"id":f.id,"name":f.display_name or account.full_name,"department":await db.scalar(select(Department.name).where(Department.id==f.department_id)) if f.department_id else None,"designation":f.designation},"kpis":{"active_mentees":len(items),"active_internships":sum(len(x["participations"]) for x in items),"pending_weekly_reviews":pending,"reports_ready_for_review":0,"latest_griffin_average":None},"needs_faculty_action":actions,"mentees":items}
@router.get("/mentees")
async def list_mentees(account:CurrentAccount,db:DbSession,tenant:TenantContextDep,include_history:bool=False):
 await require_faculty_supervision_role(db, account)
 f=await faculty(db,account,tenant); q=select(Student,StudentProfile,Account).join(FacultyStudentMentorship,FacultyStudentMentorship.student_id==Student.id).join(StudentProfile,StudentProfile.student_id==Student.id).join(Account,Account.id==Student.account_id).join(Department,Department.id==StudentProfile.department_id).join(School,School.id==Department.school_id).where(FacultyStudentMentorship.institution_id==tenant.institution_id,FacultyStudentMentorship.faculty_id==f.id,School.institution_id==tenant.institution_id)
 if not include_history:q=q.where(FacultyStudentMentorship.is_active.is_(True))
 return {"items":[await summary(db,*r,tenant.institution_id) for r in (await db.execute(q.distinct())).all()]}
@router.get("/mentees/{student_id}/workspace")
async def workspace(student_id:int,account:CurrentAccount,db:DbSession,tenant:TenantContextDep):
 await require_faculty_supervision_role(db, account)
 f=await faculty(db,account,tenant); s,p,a=await mentee(db,f.id,student_id,tenant.institution_id); base=await summary(db,s,p,a,tenant.institution_id); hist=(await db.scalars(select(FacultyStudentMentorship).where(FacultyStudentMentorship.institution_id==tenant.institution_id,FacultyStudentMentorship.student_id==student_id).order_by(FacultyStudentMentorship.assigned_at.desc()))).all(); ps=(await db.scalars(select(InternshipParticipation).where(InternshipParticipation.institution_id==tenant.institution_id,InternshipParticipation.student_id==p.id))).all(); ids=[x.id for x in ps]
 logs=(await db.scalars(select(InternshipWorkLog).where(InternshipWorkLog.participation_id.in_(ids)).order_by(InternshipWorkLog.work_date.desc()))).all() if ids else []; fb=(await db.scalars(select(InternshipWeeklyFeedback).where(InternshipWeeklyFeedback.institution_id==tenant.institution_id,InternshipWeeklyFeedback.participation_id.in_(ids)).order_by(InternshipWeeklyFeedback.week_number.desc()))).all() if ids else []
 versions=(await db.execute(select(ReportVersion,StorageFile,GriffinEvaluation,GriffinResultSnapshot).join(ReportSubmission,ReportSubmission.id==ReportVersion.submission_id).join(InternshipParticipation,InternshipParticipation.placement_id==ReportSubmission.placement_id).join(StorageFile,StorageFile.id==ReportVersion.file_id).outerjoin(GriffinEvaluation,GriffinEvaluation.report_version_id==ReportVersion.id).outerjoin(GriffinResultSnapshot,GriffinResultSnapshot.griffin_evaluation_id==GriffinEvaluation.id).where(InternshipParticipation.institution_id==tenant.institution_id,InternshipParticipation.student_id==p.id))).all() if ids else []
 reports=[]
 for v,file,e,result in versions:
  attempts=(await db.scalars(select(GriffinEvaluationAttempt).where(GriffinEvaluationAttempt.griffin_evaluation_id==e.id).order_by(GriffinEvaluationAttempt.attempt_number))).all() if e else []
  reports.append({"version_id":v.id,"version_number":v.version_number,"sha256":file.sha256_hash,"file_name":file.original_name,"file_path":file.file_path,"griffin_score":float(result.alignment_score) if result else None,"evaluation_status":e.current_status if e else None,"attempts":[{"attempt_number":x.attempt_number,"status":x.execution_status,"error":x.error_message} for x in attempts]})
 return {"mentee":base,"mentorship_history":[{"id":x.id,"faculty_id":x.faculty_id,"is_active":x.is_active,"is_primary":x.is_primary,"assigned_at":x.assigned_at.isoformat(),"ended_at":x.ended_at.isoformat() if x.ended_at else None,"notes":x.notes} for x in hist],"participations":base["participations"],"daily_logs":[{"id":x.id,"date":(x.log_date or x.work_date).isoformat(),"summary":x.summary,"tasks_completed":x.tasks_completed,"status":x.status} for x in logs],"weekly_feedback":[{"id":x.id,"week_number":x.week_number,"reviewer_type":x.reviewer_type,"feedback_text":x.feedback_text,"overall_rating":float(x.overall_rating) if x.overall_rating is not None else None,"status":x.status} for x in fb],"reports":reports}
class FeedbackIn(BaseModel):
 model_config=ConfigDict(extra="forbid")
 week_number:int=Field(ge=1); week_start:__import__("datetime").date; feedback_text:str=Field(min_length=1,max_length=10000); overall_rating:Decimal|None=Field(default=None,ge=0,le=5)
@router.post("/participations/{participation_id}/weekly-feedback")
async def feedback(participation_id:int,payload:FeedbackIn,account:CurrentAccount,db:DbSession,tenant:TenantContextDep):
 await require_faculty_supervision_role(db, account)
 f=await faculty(db,account,tenant); part=await db.scalar(select(InternshipParticipation).where(InternshipParticipation.id==participation_id,InternshipParticipation.institution_id==tenant.institution_id))
 if not part:raise HTTPException(404,"Participation not found")
 owner=await db.scalar(select(StudentProfile.student_id).where(StudentProfile.id==part.student_id))
 if owner is None:raise HTTPException(404,"Participation owner not found")
 await mentee(db,f.id,owner,tenant.institution_id)
 row=await db.scalar(select(InternshipWeeklyFeedback).where(InternshipWeeklyFeedback.institution_id==tenant.institution_id,InternshipWeeklyFeedback.participation_id==participation_id,InternshipWeeklyFeedback.week_number==payload.week_number,InternshipWeeklyFeedback.reviewer_type=="faculty_mentor",InternshipWeeklyFeedback.reviewer_account_id==str(account.id)))
 now=datetime.now(timezone.utc)
 if row is None:row=InternshipWeeklyFeedback(institution_id=tenant.institution_id,participation_id=participation_id,week_number=payload.week_number,week_start=payload.week_start,reviewer_type="faculty_mentor",reviewer_account_id=str(account.id),mentor_account_id=str(account.id));db.add(row)
 row.feedback_text=payload.feedback_text.strip();row.overall_rating=payload.overall_rating;row.status="submitted";row.submitted_at=now;row.updated_at=now;await db.flush()
 AuditService(db).record(str(account.id),tenant.institution_id,"faculty.weekly_feedback_submitted","internship_weekly_feedback",str(row.id),{"participation_id":participation_id,"student_id":owner,"week_number":payload.week_number});AuditService(db).record(str(account.id),tenant.institution_id,"faculty.mentee_reviewed","internship_participation",str(participation_id),{"student_id":owner,"week_number":payload.week_number});await db.commit();await db.refresh(row)
 return {"id":row.id,"participation_id":row.participation_id,"week_number":row.week_number,"reviewer_type":row.reviewer_type,"feedback_text":row.feedback_text,"status":row.status,"submitted_at":row.submitted_at.isoformat()}

from app.models.external_applications import StudentExternalApplication, StudentApplicationReminder


@router.get("/mentees/{student_id}/external-applications")
async def mentee_external_applications(
    student_id: int,
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    faculty_profile = await faculty(db, account, tenant)
    assigned = await db.scalar(select(FacultyStudentMentorship.id).where(
        FacultyStudentMentorship.institution_id == tenant.institution_id,
        FacultyStudentMentorship.faculty_id == faculty_profile.id,
        FacultyStudentMentorship.student_id == student_id,
        FacultyStudentMentorship.is_active.is_(True),
    ))
    if assigned is None:
        raise HTTPException(status_code=403, detail="Not assigned to this student")

    rows = (await db.scalars(
        select(StudentExternalApplication).where(
            StudentExternalApplication.institution_id == tenant.institution_id,
            StudentExternalApplication.student_id == student_id,
        ).order_by(StudentExternalApplication.deadline_date.asc().nullslast(),
                   StudentExternalApplication.updated_at.desc())
    )).all()
    application_ids = [row.id for row in rows]
    reminders = (await db.scalars(select(StudentApplicationReminder).where(
        StudentApplicationReminder.institution_id == tenant.institution_id,
        StudentApplicationReminder.student_id == student_id,
        StudentApplicationReminder.external_application_id.in_(application_ids or ["__none__"]),
    ).order_by(StudentApplicationReminder.remind_at.asc()))).all()
    reminders_by_app: dict[str, list[dict]] = {}
    for reminder in reminders:
        reminders_by_app.setdefault(reminder.external_application_id, []).append({
            "id": reminder.id,
            "title": reminder.title,
            "reminder_type": reminder.reminder_type,
            "remind_at": reminder.remind_at.isoformat(),
            "is_completed": reminder.is_completed,
            "completed_at": reminder.completed_at.isoformat() if reminder.completed_at else None,
        })
    items = []
    for row in rows:
        items.append({
            "id": row.id, "category": row.category, "organization_name": row.organization_name,
            "country_or_location": row.country_or_location, "program_or_role_title": row.program_or_role_title,
            "application_url": row.application_url, "contact_person_name": row.contact_person_name,
            "contact_email": row.contact_email, "status": row.status,
            "applied_date": row.applied_date.isoformat() if row.applied_date else None,
            "deadline_date": row.deadline_date.isoformat() if row.deadline_date else None,
            "notes": row.notes, "created_at": row.created_at.isoformat(),
            "updated_at": row.updated_at.isoformat(),
            "reminders": reminders_by_app.get(row.id, []),
        })
    return {"student_id": student_id, "items": items, "read_only": True}


@router.get("/reviews/pending")
async def pending_reviews(
    account: CurrentAccount,
    db: DbSession,
    tenant: TenantContextDep,
):
    """Return weeks awaiting this faculty member's review across active mentees."""
    from sqlalchemy import exists, and_
    from app.models.academic import Student as StudentModel, StudentProfile as StudentProfileModel

    await require_faculty_supervision_role(db, account)
    profile = await faculty(db, account, tenant)
    faculty_feedback_exists = exists(
        select(InternshipWeeklyFeedback.id).where(
            InternshipWeeklyFeedback.institution_id == tenant.institution_id,
            InternshipWeeklyFeedback.participation_id == InternshipWeeklyFeedback.participation_id,
            InternshipWeeklyFeedback.week_number == InternshipWeeklyFeedback.week_number,
            InternshipWeeklyFeedback.reviewer_type == "faculty_mentor",
            InternshipWeeklyFeedback.reviewer_account_id == str(account.id),
            InternshipWeeklyFeedback.status == "submitted",
        )
    )
    rows = (await db.execute(
        select(
            InternshipWeeklyFeedback,
            InternshipParticipation,
            StudentModel,
            Account,
        )
        .join(InternshipParticipation, InternshipParticipation.id == InternshipWeeklyFeedback.participation_id)
        .join(FacultyStudentMentorship, and_(
            FacultyStudentMentorship.student_id == StudentProfileModel.student_id,
            FacultyStudentMentorship.institution_id == tenant.institution_id,
            FacultyStudentMentorship.faculty_id == profile.id,
            FacultyStudentMentorship.is_active.is_(True),
        ))
        .join(StudentProfileModel, StudentProfileModel.id == InternshipParticipation.student_id)
        .join(StudentModel, StudentModel.id == StudentProfileModel.student_id)
        .join(Account, Account.id == StudentModel.account_id)
        .where(
            InternshipParticipation.institution_id == tenant.institution_id,
            InternshipWeeklyFeedback.institution_id == tenant.institution_id,
            InternshipWeeklyFeedback.reviewer_type.in_(["student_self", "industry_mentor"]),
            ~exists(select(InternshipWeeklyFeedback.id).where(
                InternshipWeeklyFeedback.institution_id == tenant.institution_id,
                InternshipWeeklyFeedback.participation_id == InternshipWeeklyFeedback.participation_id,
                InternshipWeeklyFeedback.week_number == InternshipWeeklyFeedback.week_number,
                InternshipWeeklyFeedback.reviewer_type == "faculty_mentor",
                InternshipWeeklyFeedback.reviewer_account_id == str(account.id),
                InternshipWeeklyFeedback.status == "submitted",
            )),
        )
        .order_by(InternshipWeeklyFeedback.week_number.desc())
    )).all()
    unique = {}
    for feedback_row, participation, student, person in rows:
        key = (participation.id, feedback_row.week_number)
        unique[key] = {
            "participation_id": participation.id,
            "student_id": student.id,
            "student_name": person.full_name,
            "internship_title": participation.title,
            "week_number": feedback_row.week_number,
            "week_start": feedback_row.week_start.isoformat(),
            "source_reviewers": sorted({
                row.reviewer_type for row in rows
                if row[1].id == participation.id and row[0].week_number == feedback_row.week_number
            }),
        }
    return {"items": list(unique.values()), "total": len(unique)}
