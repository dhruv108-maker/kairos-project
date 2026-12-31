"""Tenant-scoped NAAC evidence, surveys, and faculty SSR activity."""
from datetime import date, datetime
from sqlalchemy import Boolean, CheckConstraint, Date, ForeignKey, Index, Integer, String, Text, TIMESTAMP, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column
from app.models.base import Base

STUDENT_CRITERIA = (
    "1.3.2_experiential_learning", "3.3_research_publication", "3.4_extension_outreach",
    "5.1_capability_enhancement", "5.2_higher_education_exam", "5.3_awards_sports_cultural",
)
FACULTY_CRITERIA = (
    "2.2.1_remedial_advanced_sessions", "2.3.2_ict_teaching_innovation",
    "2.3.3_mentor_mentee_register", "3.3_faculty_publication_patent",
    "3.5_industry_mou_linkage", "6.3_fdp_workshop",
)

class StudentSemesterPerformance(Base):
    __tablename__ = "student_semester_performance"
    __table_args__ = (
        UniqueConstraint("institution_id", "student_id", "semester_number", name="uq_student_semester_performance"),
        Index("ix_student_semester_performance_tenant_student_semester", "institution_id", "student_id", "semester_number"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="CASCADE"), nullable=False)
    semester_number: Mapped[int] = mapped_column(Integer, nullable=False)
    sgpa: Mapped[float | None] = mapped_column(nullable=True)
    credits_earned: Mapped[float] = mapped_column(default=0, nullable=False)
    attendance_pct: Mapped[float | None] = mapped_column(nullable=True)
    backlog_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    recorded_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())

class NaacStudentRecord(Base):
    __tablename__ = "naac_student_records"
    __table_args__ = (
        CheckConstraint("naac_criterion IN ('1.3.2_experiential_learning','3.3_research_publication','3.4_extension_outreach','5.1_capability_enhancement','5.2_higher_education_exam','5.3_awards_sports_cultural')", name="ck_naac_student_criterion"),
        CheckConstraint("level IN ('institutional','state','national','international')", name="ck_naac_student_level"),
        CheckConstraint("dvv_status IN ('pending_mentor','mentor_verified','iqac_approved','rejected')", name="ck_naac_student_dvv_status"),
        Index("ix_naac_student_tenant_criterion_year_status", "institution_id", "naac_criterion", "academic_year", "dvv_status"),
        Index("ix_naac_student_tenant_student", "institution_id", "student_id"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False, index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="RESTRICT"), nullable=False, index=True)
    naac_criterion: Mapped[str] = mapped_column(String(48), nullable=False)
    academic_year: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    issuing_body_or_journal: Mapped[str] = mapped_column(String(255), nullable=False)
    level: Mapped[str] = mapped_column(String(20), nullable=False)
    outcome_or_score: Mapped[str | None] = mapped_column(String(255))
    event_date: Mapped[date] = mapped_column(Date, nullable=False)
    storage_file_id: Mapped[str | None] = mapped_column(ForeignKey("storage_files.id", ondelete="RESTRICT"))
    sha256_hash: Mapped[str | None] = mapped_column(String(64))
    dvv_status: Mapped[str] = mapped_column(String(24), nullable=False, server_default="pending_mentor")
    verified_by_faculty_id: Mapped[int | None] = mapped_column(ForeignKey("faculty.id", ondelete="SET NULL"))
    verified_at: Mapped[datetime | None] = mapped_column(TIMESTAMP)
    remarks: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())

class NaacSssResponse(Base):
    __tablename__ = "naac_sss_responses"
    __table_args__ = (
        UniqueConstraint("institution_id", "student_id", "academic_year", name="uq_naac_sss_student_year"),
        *[CheckConstraint(f"{column} BETWEEN 1 AND 5", name=f"ck_naac_sss_{column}") for column in (
            "teaching_learning_score", "mentoring_support_score", "internship_exposure_score",
            "ict_infrastructure_score", "overall_satisfaction_score")],
        Index("ix_naac_sss_tenant_year", "institution_id", "academic_year"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False, index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id", ondelete="RESTRICT"), nullable=False)
    academic_year: Mapped[str] = mapped_column(String(16), nullable=False)
    teaching_learning_score: Mapped[int] = mapped_column(Integer, nullable=False)
    mentoring_support_score: Mapped[int] = mapped_column(Integer, nullable=False)
    internship_exposure_score: Mapped[int] = mapped_column(Integer, nullable=False)
    ict_infrastructure_score: Mapped[int] = mapped_column(Integer, nullable=False)
    overall_satisfaction_score: Mapped[int] = mapped_column(Integer, nullable=False)
    qualitative_feedback: Mapped[str | None] = mapped_column(Text)
    submitted_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())

class NaacFacultyActivity(Base):
    __tablename__ = "naac_faculty_activities"
    __table_args__ = (
        CheckConstraint("naac_criterion IN ('2.2.1_remedial_advanced_sessions','2.3.2_ict_teaching_innovation','2.3.3_mentor_mentee_register','3.3_faculty_publication_patent','3.5_industry_mou_linkage','6.3_fdp_workshop')", name="ck_naac_faculty_criterion"),
        Index("ix_naac_faculty_tenant_faculty_criterion_year", "institution_id", "faculty_id", "naac_criterion", "academic_year"),
    )
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    institution_id: Mapped[str] = mapped_column(ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False, index=True)
    faculty_id: Mapped[int] = mapped_column(ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False, index=True)
    naac_criterion: Mapped[str] = mapped_column(String(48), nullable=False)
    academic_year: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    beneficiary_count: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    description: Mapped[str | None] = mapped_column(Text)
    storage_file_id: Mapped[str | None] = mapped_column(ForeignKey("storage_files.id", ondelete="RESTRICT"))
    sha256_hash: Mapped[str | None] = mapped_column(String(64))
    event_date: Mapped[date] = mapped_column(Date, nullable=False)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP, nullable=False, server_default=func.now())
