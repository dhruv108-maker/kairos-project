"""Institution-scoped faculty mentor assignments with immutable history."""
from datetime import datetime

from sqlalchemy import Boolean, ForeignKey, Index, Integer, String, Text, TIMESTAMP, text, func
from sqlalchemy.dialects.mysql import BIGINT as MYSQL_BIGINT
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class FacultyStudentMentorship(Base):
    __tablename__ = "faculty_mentorships"
    __table_args__ = (
        Index(
            "uq_active_primary_mentor",
            "institution_id",
            "student_id",
            unique=True,
            sqlite_where=text("is_active = 1 AND is_primary = 1"),
        ),
        Index("ix_faculty_mentorships_tenant_student_active", "institution_id", "student_id", "is_active"),
        Index("ix_faculty_mentorships_tenant_faculty", "institution_id", "faculty_id"),
    )

    id: Mapped[int] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"),
        primary_key=True, autoincrement=True,
    )
    institution_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False,
    )
    faculty_id: Mapped[int] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"),
        ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False,
    )
    student_id: Mapped[int] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"),
        ForeignKey("students.id", ondelete="RESTRICT"), nullable=False,
    )
    is_primary: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="1")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="1")
    assigned_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
    ended_at: Mapped[datetime | None] = mapped_column(TIMESTAMP)
    # Compatibility fields retained for existing academic-admin and dashboard readers.
    starts_on: Mapped[datetime | None] = mapped_column(TIMESTAMP, nullable=True)
    ends_on: Mapped[datetime | None] = mapped_column(TIMESTAMP, nullable=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, server_default="active")
    assigned_by_account_id: Mapped[int | str | None] = mapped_column(
        MYSQL_BIGINT(unsigned=True).with_variant(String(36), "sqlite"),
        ForeignKey("accounts.id", ondelete="RESTRICT"),
    )
    notes: Mapped[str | None] = mapped_column(Text)
