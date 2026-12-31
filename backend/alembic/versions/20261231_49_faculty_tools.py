"""Create tenant-scoped faculty mentoring, evaluation, and student repository tables."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "20261231_49"
down_revision = "20261231_48"
branch_labels = None
depends_on = None

def _has_table(name: str) -> bool:
    return inspect(op.get_bind()).has_table(name)

def upgrade() -> None:
    bind = op.get_bind()
    if not _has_table("faculty_mentoring_sessions"):
        op.create_table(
            "faculty_mentoring_sessions",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("faculty_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), sa.ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), sa.ForeignKey("students.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("participation_id", sa.Integer(), sa.ForeignKey("internship_participations.id", ondelete="SET NULL")),
            sa.Column("session_date", sa.TIMESTAMP(), nullable=False),
            sa.Column("mode", sa.String(20), nullable=False, server_default="video_call"),
            sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="30"),
            sa.Column("agenda_topics", sa.Text(), nullable=False),
            sa.Column("discussion_summary", sa.Text(), nullable=False),
            sa.Column("action_items_json", sa.JSON(), nullable=False),
            sa.Column("next_checkin_date", sa.Date()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("mode IN ('in_person','video_call','async_review')", name="ck_faculty_mentoring_mode"),
        )
    if not _has_table("faculty_student_evaluations"):
        op.create_table(
            "faculty_student_evaluations",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("faculty_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), sa.ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), sa.ForeignKey("students.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("participation_id", sa.Integer(), sa.ForeignKey("internship_participations.id", ondelete="SET NULL")),
            sa.Column("evaluation_period", sa.String(20), nullable=False),
            sa.Column("period_label", sa.String(160), nullable=False),
            sa.Column("technical_competency_score", sa.Float()),
            sa.Column("communication_score", sa.Float()),
            sa.Column("punctuality_consistency_score", sa.Float()),
            sa.Column("problem_solving_score", sa.Float()),
            sa.Column("overall_weighted_score", sa.Float()),
            sa.Column("grade_recommendation", sa.String(24)),
            sa.Column("strengths_notes", sa.Text()),
            sa.Column("improvement_plan", sa.Text()),
            sa.Column("is_finalized", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("evaluated_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("evaluation_period IN ('week_check','mid_term','final_viva','milestone')", name="ck_faculty_eval_period"),
            sa.CheckConstraint("grade_recommendation IS NULL OR grade_recommendation IN ('O','A+','A','B+','B','C','NEEDS_IMPROVEMENT')", name="ck_faculty_eval_grade"),
            sa.CheckConstraint("technical_competency_score IS NULL OR technical_competency_score BETWEEN 0 AND 100", name="ck_faculty_eval_technical_competency_score"),
            sa.CheckConstraint("communication_score IS NULL OR communication_score BETWEEN 0 AND 100", name="ck_faculty_eval_communication_score"),
            sa.CheckConstraint("punctuality_consistency_score IS NULL OR punctuality_consistency_score BETWEEN 0 AND 100", name="ck_faculty_eval_punctuality_consistency_score"),
            sa.CheckConstraint("problem_solving_score IS NULL OR problem_solving_score BETWEEN 0 AND 100", name="ck_faculty_eval_problem_solving_score"),
            sa.CheckConstraint("overall_weighted_score IS NULL OR overall_weighted_score BETWEEN 0 AND 100", name="ck_faculty_eval_overall_weighted_score"),
        )
    if not _has_table("student_repository_items"):
        op.create_table(
            "student_repository_items",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"), sa.ForeignKey("students.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("uploaded_by_account_id", sa.String(36), sa.ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("uploaded_by_role", sa.String(24), nullable=False),
            sa.Column("folder_category", sa.String(32), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("description", sa.Text()),
            sa.Column("storage_file_id", sa.String(36), sa.ForeignKey("storage_files.id", ondelete="SET NULL")),
            sa.Column("external_link", sa.String(2048)),
            sa.Column("sha256_hash", sa.String(64)),
            sa.Column("is_verified_by_faculty", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("uploaded_by_role IN ('student','faculty_mentor','institute_admin')", name="ck_student_repository_uploader_role"),
            sa.CheckConstraint("folder_category IN ('resumes_cv','internship_reports','certificates_offers','mentoring_notes','project_artifacts')", name="ck_student_repository_folder"),
        )
    indexes = [
        ("ix_faculty_mentoring_tenant_faculty_student_date", "faculty_mentoring_sessions", ["institution_id","faculty_id","student_id","session_date"]),
        ("ix_faculty_eval_tenant_student_evaluated", "faculty_student_evaluations", ["institution_id","student_id","evaluated_at"]),
        ("ix_student_repository_tenant_student_folder", "student_repository_items", ["institution_id","student_id","folder_category"]),
    ]
    for name, table, columns in indexes:
        if name not in {item["name"] for item in inspect(bind).get_indexes(table)}:
            op.create_index(name, table, columns)
    for table, col in [
        ("faculty_mentoring_sessions","institution_id"),("faculty_mentoring_sessions","faculty_id"),("faculty_mentoring_sessions","student_id"),
        ("faculty_student_evaluations","institution_id"),("faculty_student_evaluations","faculty_id"),("faculty_student_evaluations","student_id"),
        ("student_repository_items","institution_id"),("student_repository_items","student_id")
    ]:
        name = f"ix_{table}_{col}"
        if name not in {item["name"] for item in inspect(bind).get_indexes(table)}:
            op.create_index(name, table, [col])

def downgrade() -> None:
    bind = op.get_bind()
    for table in ("student_repository_items","faculty_student_evaluations","faculty_mentoring_sessions"):
        if _has_table(table):
            op.drop_table(table)
