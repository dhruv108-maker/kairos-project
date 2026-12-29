"""Persistent Griffin workspace metadata and result snapshots."""
from datetime import datetime
from sqlalchemy import BigInteger, ForeignKey, JSON, String, TIMESTAMP, Numeric, Text, Integer, func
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
    placement_id: Mapped[str | None] = mapped_column(ForeignKey("internship_placements.id", ondelete="SET NULL"), nullable=True, index=True)
    student_profile_id: Mapped[int | None] = mapped_column(ForeignKey("student_profiles.id", ondelete="SET NULL"), nullable=True, index=True)
    institution_id: Mapped[str | None] = mapped_column(ForeignKey("institutions.id", ondelete="SET NULL"), nullable=True, index=True)
    linkage_status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="UNLINKED")
    status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="CREATED", index=True)
    curriculum: Mapped[dict | None] = mapped_column(JSON)
    reports: Mapped[list | None] = mapped_column(JSON)
    griffin_job_id: Mapped[str | None] = mapped_column(String(128), index=True)
    results: Mapped[dict | list | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now(), onupdate=func.now())



class StudentGriffinAssessment(Base):
    """Immutable-ish structured Griffin result snapshot linked to a canonical placement."""
    __tablename__ = "student_griffin_assessments"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    student_profile_id: Mapped[int] = mapped_column(ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False, index=True)
    placement_id: Mapped[str] = mapped_column(ForeignKey("internship_placements.id", ondelete="RESTRICT"), nullable=False, index=True)
    workspace_record_id: Mapped[str] = mapped_column(ForeignKey("griffin_workspace_records.id", ondelete="CASCADE"), nullable=False, unique=True)
    griffin_job_id: Mapped[str] = mapped_column(String(128), nullable=False, unique=True)
    overall_score: Mapped[float | None] = mapped_column(Numeric(6, 2), nullable=True)
    feedback: Mapped[str | None] = mapped_column(Text, nullable=True)
    competency_tags: Mapped[list | None] = mapped_column(JSON, nullable=True)
    raw_result: Mapped[dict | list] = mapped_column(JSON, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
