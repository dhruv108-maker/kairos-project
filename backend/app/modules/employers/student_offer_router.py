from datetime import datetime, timezone
import logging
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, field_validator
from sqlalchemy import select

from app.api.dependencies import CurrentAccount, DbSession
from app.models.academic import Account, StudentProfile, Department, School
from app.models.employers import RecruitmentOffer
from app.models.institutions import InstitutionMembership
from app.models.internship import InternshipApplication, InternshipPlacement, RecruitmentStageEvent
from app.modules.audit.service import AuditService
from app.services.email import send_workflow_notification

router = APIRouter(tags=["student-recruitment"])
logger = logging.getLogger(__name__)


class OfferResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    response: str

    @field_validator("response")
    @classmethod
    def valid_response(cls, value: str) -> str:
        value = value.strip().upper()
        if value not in {"ACCEPTED", "DECLINED"}:
            raise ValueError("response must be ACCEPTED or DECLINED")
        return value


@router.post("/students/applications/{application_id}/offers/{offer_id}/respond")
async def respond_to_offer(application_id: str, offer_id: str, payload: OfferResponse, account: CurrentAccount, db: DbSession):
    student = await db.scalar(select(StudentProfile).where(StudentProfile.account_id == account.id))
    if student is None:
        raise HTTPException(status_code=403, detail="A student profile is required")
    application = await db.get(InternshipApplication, application_id)
    if application is None or application.student_id != student.id:
        raise HTTPException(status_code=404, detail="Application not found")
    offer = await db.get(RecruitmentOffer, offer_id)
    if offer is None or offer.application_id != application.id:
        raise HTTPException(status_code=404, detail="Offer not found for this application")
    if offer.status != "ISSUED":
        raise HTTPException(status_code=409, detail="Only an issued offer can be accepted or declined")
    now = datetime.now(timezone.utc).replace(tzinfo=None)
    if offer.expires_at is not None and offer.expires_at <= now:
        offer.status = "EXPIRED"
        offer.responded_at = now
        await db.commit()
        raise HTTPException(status_code=409, detail="This offer has expired")
    offer.status = payload.response
    offer.responded_at = now
    placement = None
    if payload.response == "ACCEPTED":
        institution_id = None
        if student.department_id:
            department = await db.get(Department, student.department_id)
            school = await db.get(School, department.school_id) if department else None
            institution_id = school.institution_id if school else None
        if institution_id is None and student.cohort_id:
            from app.models.academic import Cohort, AcademicYear
            cohort = await db.get(Cohort, student.cohort_id)
            academic_year = await db.get(AcademicYear, cohort.academic_year_id) if cohort else None
            institution_id = academic_year.institution_id if academic_year else None
        if institution_id is None:
            raise HTTPException(status_code=409, detail="Your student profile is not linked to an institution. Contact your institution administrator before accepting this offer.")
        placement = await db.scalar(select(InternshipPlacement).where(
            InternshipPlacement.application_id == application.id
        ).with_for_update())
        if placement is None:
            placement = InternshipPlacement(
                id=str(uuid4()), application_id=application.id, student_id=student.id,
                institution_id=institution_id, status="PENDING_CONFIRMATION",
                faculty_supervisor_id=None, industry_mentor_account_id=None,
                start_date=None, end_date=None,
            )
            db.add(placement)
        elif placement.status != "PENDING_CONFIRMATION":
            raise HTTPException(status_code=409, detail="A placement already exists and is not awaiting confirmation")
        old_stage = application.recruitment_stage or "OFFER"
        if old_stage == "OFFER":
            application.recruitment_stage = "HIRED"
            application.status = "OFFERED"
            db.add(RecruitmentStageEvent(
                id=str(uuid4()), application_id=application.id, actor_account_id=account.id,
                from_stage="OFFER", to_stage="HIRED", note="Candidate accepted offer",
            ))
    AuditService(db).record(account.id, None, "recruitment.offer_responded", "recruitment_offer", offer.id,
        {"application_id": application.id, "response": payload.response})
    notify_institution_id = placement.institution_id if payload.response == "ACCEPTED" and placement is not None else None
    notify_placement_id = placement.id if notify_institution_id else None
    notify_student_name = student.full_name
    await db.commit()
    await db.refresh(offer)
    if notify_institution_id and notify_placement_id:
        admin_emails = (await db.scalars(
            select(Account.email).join(
                InstitutionMembership, InstitutionMembership.account_id == Account.id
            ).where(
                InstitutionMembership.institution_id == notify_institution_id,
                InstitutionMembership.role == "INSTITUTION_ADMIN",
                InstitutionMembership.status == "ACTIVE",
                Account.is_active.is_(True),
                Account.email.is_not(None),
            )
        )).all()
        for admin_email in admin_emails:
            try:
                await send_workflow_notification(
                    email=admin_email,
                    subject="Kairos placement awaiting institution confirmation",
                    message=f"{notify_student_name} accepted an offer. Placement {notify_placement_id} is awaiting an institution administrator to confirm dates and assign a faculty supervisor.",
                )
            except Exception as exc:
                logger.warning("Placement confirmation email could not be sent; placement_id=%s error_type=%s", notify_placement_id, type(exc).__name__)
    return {
        "offer_id": offer.id, "status": offer.status, "responded_at": offer.responded_at,
        "application_stage": application.recruitment_stage,
        "placement": {"id": placement.id, "status": placement.status} if placement else None,
    }
