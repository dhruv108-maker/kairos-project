"""Tenant-scoped mentoring, rubric evaluation, and student repository records."""
from datetime import date, datetime
from sqlalchemy import Boolean, CheckConstraint, Date, Float, ForeignKey, Index, Integer, JSON, String, Text, TIMESTAMP, func
from sqlalchemy.dialects.mysql import BIGINT as MYSQL_BIGINT
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base


class FacultyMentoringSession(Base):
    __tablename__ = "faculty_mentoring_sessions"
    __table_args__ = (
        CheckConstraint("mode IN ('in_person','video_call','async_review')", name="ck_faculty_mentoring_mode"),
        Index("ix_faculty_mentoring_tenant_faculty_student_date", "institution_id", "faculty_id", "student_id", "session_date"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False, index=True)
    faculty_id: Mapped[int] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False, index=True)
    student_id: Mapped[int] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True)
    participation_id: Mapped[int | None] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("internship_participations.id", ondelete="SET NULL"))
    session_date: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False)
    mode: Mapped[str] = mapped_column(String(20), nullable=False, server_default="video_call")
    duration_minutes: Mapped[int] = mapped_column(Integer, nullable=False, server_default="30")
    agenda_topics: Mapped[str] = mapped_column(Text, nullable=False)
    discussion_summary: Mapped[str] = mapped_column(Text, nullable=False)
    action_items_json: Mapped[list] = mapped_column(JSON, nullable=False, default=list)
    next_checkin_date: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())


class FacultyStudentEvaluation(Base):
    __tablename__ = "faculty_student_evaluations"
    __table_args__ = (
        CheckConstraint("evaluation_period IN ('week_check','mid_term','final_viva','milestone')", name="ck_faculty_eval_period"),
        CheckConstraint("period_label IS NOT NULL AND length(period_label) <= 160", name="ck_faculty_eval_period_label"),
        CheckConstraint("grade_recommendation IS NULL OR grade_recommendation IN ('O','A+','A','B+','B','C','NEEDS_IMPROVEMENT')", name="ck_faculty_eval_grade"),
        *[CheckConstraint(f"{column} IS NULL OR ({column} >= 0 AND {column} <= 100)", name=f"ck_faculty_eval_{column}") for column in ("technical_competency_score", "communication_score", "punctuality_consistency_score", "problem_solving_score", "overall_weighted_score")],
        Index("ix_faculty_eval_tenant_student_evaluated", "institution_id", "student_id", "evaluated_at"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False, index=True)
    faculty_id: Mapped[int] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False, index=True)
    student_id: Mapped[int] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True)
    participation_id: Mapped[int | None] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("internship_participations.id", ondelete="SET NULL"))
    evaluation_period: Mapped[str] = mapped_column(String(20), nullable=False)
    period_label: Mapped[str] = mapped_column(String(160), nullable=False)
    technical_competency_score: Mapped[float | None] = mapped_column(Float)
    communication_score: Mapped[float | None] = mapped_column(Float)
    punctuality_consistency_score: Mapped[float | None] = mapped_column(Float)
    problem_solving_score: Mapped[float | None] = mapped_column(Float)
    overall_weighted_score: Mapped[float | None] = mapped_column(Float)
    grade_recommendation: Mapped[str | None] = mapped_column(String(24))
    strengths_notes: Mapped[str | None] = mapped_column(Text)
    improvement_plan: Mapped[str | None] = mapped_column(Text)
    is_finalized: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="0")
    evaluated_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())


class StudentRepositoryItem(Base):
    __tablename__ = "student_repository_items"
    __table_args__ = (
        CheckConstraint("uploaded_by_role IN ('student','faculty_mentor','institute_admin')", name="ck_student_repository_uploader_role"),
        CheckConstraint("folder_category IN ('resumes_cv','internship_reports','certificates_offers','mentoring_notes','project_artifacts')", name="ck_student_repository_folder"),
        Index("ix_student_repository_tenant_student_folder", "institution_id", "student_id", "folder_category"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False, index=True)
    student_id: Mapped[int] = mapped_column(MYSQL_BIGINT(unsigned=True).with_variant(Integer, "sqlite"), ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True)
    uploaded_by_account_id: Mapped[str] = mapped_column(String(36), ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False)
    uploaded_by_role: Mapped[str] = mapped_column(String(24), nullable=False)
    folder_category: Mapped[str] = mapped_column(String(32), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    storage_file_id: Mapped[str | None] = mapped_column(ForeignKey("storage_files.id", ondelete="SET NULL"))
    external_link: Mapped[str | None] = mapped_column(String(2048))
    sha256_hash: Mapped[str | None] = mapped_column(String(64))
    is_verified_by_faculty: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default="0")
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
