"""Student-managed application records outside the Kairos Jobs application flow."""
from datetime import date, datetime
from sqlalchemy import Date, ForeignKey, Index, Integer, String, Text, TIMESTAMP, func
from sqlalchemy.dialects.mysql import BIGINT as MYSQL_BIGINT
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base


class StudentApplicationTracker(Base):
    __tablename__ = "student_application_tracker"
    __table_args__ = (
        Index("ix_student_application_tracker_student_date", "student_profile_id", "application_date"),
        Index("ix_student_application_tracker_shared_by", "shared_by_faculty_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    student_profile_id: Mapped[int] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"),
        ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False
    )
    source_type: Mapped[str] = mapped_column(String(24), nullable=False)
    opportunity_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("internship_opportunities.id", ondelete="SET NULL"))
    shared_by_faculty_id: Mapped[int | None] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"),
        ForeignKey("faculty.id", ondelete="SET NULL")
    )
    created_by_account_id: Mapped[int] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(String(36), "sqlite"),
        ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False
    )
    organization: Mapped[str] = mapped_column(String(255), nullable=False)
    role_title: Mapped[str] = mapped_column(String(255), nullable=False)
    location: Mapped[str | None] = mapped_column(String(150))
    application_url: Mapped[str | None] = mapped_column(String(2048))
    reference_id: Mapped[str | None] = mapped_column(String(120))
    application_channel: Mapped[str | None] = mapped_column(String(120))
    application_date: Mapped[date | None] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(32), nullable=False, server_default="SHARED")
    latest_update: Mapped[str | None] = mapped_column(String(500))
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now(), onupdate=func.now())
