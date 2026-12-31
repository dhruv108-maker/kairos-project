from fastapi import APIRouter, HTTPException
from sqlalchemy.exc import IntegrityError
from app.api.dependencies import CurrentAccount, DbSession, TenantContextDep, account_roles
from app.models.institutions import InstitutionMembership
from app.modules.assessment.schemas import RubricCreate, BlindAssignmentCreate, BlindScoreSave
from app.modules.assessment.service import BlindAssessmentService, BlindAssessmentError
from app.modules.institutions.service import InstitutionAccessError

router = APIRouter(tags=["blind assessment"])

async def _require_faculty_or_admin(account, db, tenant):
    roles = {role.upper() for role in await account_roles(db, str(account.id))}
    if tenant.role == "STUDENT":
        raise HTTPException(status_code=403, detail="Students cannot access blind assessment endpoints")
    membership = await db.scalar(select(InstitutionMembership.role).where(
        InstitutionMembership.account_id == str(account.id),
        InstitutionMembership.institution_id == tenant.institution_id,
        InstitutionMembership.status == "ACTIVE",
    ))
    if tenant.role == "FACULTY_MENTOR":
        if not roles.intersection({"FACULTY", "FACULTY_MENTOR"}) or membership not in {"FACULTY", "FACULTY_MENTOR"}:
            raise HTTPException(status_code=403, detail="Active faculty membership required")
        return
    if tenant.role == "INSTITUTE_ADMIN":
        if membership not in {"INSTITUTE_ADMIN", "INSTITUTION_ADMIN"}:
            raise HTTPException(status_code=403, detail="Active institution administrator membership required")
        return
    if tenant.is_platform_admin:
        return
    raise HTTPException(status_code=403, detail="Blind assessment access denied")



async def _call(operation, db):
    try:
        return await operation
    except (BlindAssessmentError, InstitutionAccessError) as exc:
        raise HTTPException(status_code=exc.status_code, detail=getattr(exc, "message", str(exc))) from None
    except IntegrityError:
        await db.rollback()
        raise HTTPException(status_code=409, detail="Assessment operation conflicts with existing data") from None


def _rubric(item):
    return {"id": item.id, "institution_id": item.institution_id, "name": item.name,
        "version_number": item.version_number, "status": item.status, "created_by_account_id": item.created_by_account_id,
        "approved_by_account_id": item.approved_by_account_id, "approved_at": item.approved_at, "created_at": item.created_at}


@router.post("/assessment-rubrics", status_code=201)
async def create_rubric(payload: RubricCreate, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    if tenant.institution_id != payload.institution_id or tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="Institution-scoped administrator access required")
    item = await _call(BlindAssessmentService(db).create_rubric(payload.institution_id, account.id, payload.name,
        [criterion.model_dump() for criterion in payload.criteria]), db)
    return _rubric(item)


@router.post("/assessment-rubrics/{rubric_id}/approve")
async def approve_rubric(rubric_id: str, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    rubric = await db.get(__import__("app.models.assessment", fromlist=["AssessmentRubric"]).AssessmentRubric, rubric_id)
    if rubric is not None and rubric.institution_id != tenant.institution_id:
        raise HTTPException(status_code=404, detail="Rubric not found")
    return _rubric(await _call(BlindAssessmentService(db).approve_rubric(rubric_id, account.id), db))


@router.post("/blind-assessments/assignments", status_code=201)
async def assign_blind_assessment(payload: BlindAssignmentCreate, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    item = await _call(BlindAssessmentService(db).assign(account.id, payload.report_version_id,
        payload.rubric_id, payload.evaluator_account_id), db)
    return {"id": item.id, "report_version_id": item.report_version_id, "rubric_id": item.rubric_id,
        "evaluator_account_id": item.evaluator_account_id, "status": item.status, "created_at": item.created_at}


@router.get("/blind-assessments/me")
async def my_blind_assessments(account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    if tenant.role != "FACULTY_MENTOR":
        raise HTTPException(status_code=403, detail="Blind assessor access requires an active faculty role")
    return {"items": await _call(BlindAssessmentService(db).list_my_assignments(account.id), db)}


@router.put("/blind-assessments/assignments/{assignment_id}/scores")
async def save_blind_scores(assignment_id: str, payload: BlindScoreSave, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    if tenant.role != "FACULTY_MENTOR":
        raise HTTPException(status_code=403, detail="Blind assessor role required")
    return await _call(BlindAssessmentService(db).save_scores(assignment_id, account.id,
        [score.model_dump() for score in payload.scores], payload.submit), db)


@router.post("/blind-assessments/assignments/{assignment_id}/reopen")
async def reopen_blind_assessment(assignment_id: str, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    if tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="Institution administrator access required")
    item = await _call(BlindAssessmentService(db).reopen(assignment_id, account.id), db)
    return {"id": item.id, "status": item.status, "submitted_at": item.submitted_at}


@router.post("/blind-assessments/assignments/{assignment_id}/release")
async def release_blind_assessment(assignment_id: str, account: CurrentAccount, db: DbSession, tenant: TenantContextDep):
    await _require_faculty_or_admin(account, db, tenant)
    if tenant.role != "INSTITUTE_ADMIN" and not tenant.is_platform_admin:
        raise HTTPException(status_code=403, detail="Institution administrator access required")
    item = await _call(BlindAssessmentService(db).release(assignment_id, account.id), db)
    return {"id": item.id, "status": item.status, "released_at": item.released_at}
