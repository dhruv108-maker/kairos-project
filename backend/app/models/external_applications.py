"""Student-owned off-portal applications and follow-up reminders."""
from __future__ import annotations

from datetime import date, datetime
from uuid import uuid4

from sqlalchemy import Boolean, Date, ForeignKey, Index, String, Text, TIMESTAMP, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class StudentExternalApplication(Base):
    __tablename__ = "student_external_applications"
    __table_args__ = (
        Index("ix_external_apps_institution_id", "institution_id"),
        Index("ix_external_apps_student_id", "student_id"),
        Index("ix_external_apps_deadline_date", "deadline_date"),
        Index("ix_external_apps_institution_student_status", "institution_id", "student_id", "status"),
        Index("ix_external_apps_institution_student_deadline", "institution_id", "student_id", "deadline_date"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    institution_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False
    )
    category: Mapped[str] = mapped_column(String(32), nullable=False, server_default="foreign_institute")
    organization_name: Mapped[str] = mapped_column(String(255), nullable=False)
    country_or_location: Mapped[str | None] = mapped_column(String(150))
    program_or_role_title: Mapped[str] = mapped_column(String(255), nullable=False)
    application_url: Mapped[str | None] = mapped_column(String(2048))
    contact_person_name: Mapped[str | None] = mapped_column(String(180))
    contact_email: Mapped[str | None] = mapped_column(String(255))
    status: Mapped[str] = mapped_column(String(32), nullable=False, server_default="drafting")
    applied_date: Mapped[date | None] = mapped_column(Date)
    deadline_date: Mapped[date | None] = mapped_column(Date)
    notes: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        TIMESTAMP, nullable=False, server_default=func.now(), onupdate=func.now()
    )


class StudentApplicationReminder(Base):
    __tablename__ = "student_application_reminders"
    __table_args__ = (
        Index("ix_app_reminders_institution_id", "institution_id"),
        Index("ix_app_reminders_student_id", "student_id"),
        Index("ix_app_reminders_external_application_id", "external_application_id"),
        Index("ix_app_reminders_remind_at", "remind_at"),
        Index("ix_app_reminders_institution_student_status_date",
              "institution_id", "student_id", "is_completed", "remind_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid4()))
    institution_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False
    )
    student_id: Mapped[int] = mapped_column(
        ForeignKey("students.id", ondelete="CASCADE"), nullable=False
    )
    external_application_id: Mapped[str] = mapped_column(
        ForeignKey("student_external_applications.id", ondelete="CASCADE"), nullable=False
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    reminder_type: Mapped[str] = mapped_column(String(32), nullable=False, server_default="follow_up")
    remind_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, index=True)
    is_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="0")
    completed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
