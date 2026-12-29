"""Persistent Griffin workspace metadata and result snapshots."""
from datetime import datetime
from sqlalchemy import BigInteger, ForeignKey, JSON, String, TIMESTAMP, func
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base


class GriffinWorkspaceRecord(Base):
    __tablename__ = "griffin_workspace_records"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    owner_account_id: Mapped[int | str] = mapped_column(
        BigInteger().with_variant(String(36), "sqlite"),
        ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False, index=True,
    )
    griffin_workspace_id: Mapped[str] = mapped_column(String(128), nullable=False, unique=True, index=True)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="CREATED", index=True)
    curriculum: Mapped[dict | None] = mapped_column(JSON)
    reports: Mapped[list | None] = mapped_column(JSON)
    griffin_job_id: Mapped[str | None] = mapped_column(String(128), index=True)
    results: Mapped[dict | list | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now(), onupdate=func.now())
