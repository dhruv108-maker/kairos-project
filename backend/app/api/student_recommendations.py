"""Student recommendation routes."""
from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.database import get_db_session
from app.api.dependencies import CurrentAccount, TenantContextDep, require_role as require_account_role
from app.modules.shared.tenant_context import require_role
from app.services.job_recommender import JobRecommendationService

router = APIRouter(prefix="/student/recommendations", tags=["student-recommendations"])


@router.get("/jobs")
async def recommended_jobs(
    account: CurrentAccount,
    db: AsyncSession = Depends(get_db_session),
    tenant: TenantContextDep,
    limit: int = Query(default=5, ge=1, le=20),
    include_applied: bool = Query(default=False),
) -> dict:
    await require_account_role(db, account, "STUDENT")
    require_role(tenant, "STUDENT")
    return await JobRecommendationService(db, tenant).recommend(
        str(account.id), limit=limit, include_applied=include_applied
    )
