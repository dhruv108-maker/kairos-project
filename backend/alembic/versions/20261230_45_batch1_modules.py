"""SQLite-safe additive tables for faculty mentorship and internship feedback.

Revision ID: 20261230_45
Revises: 20261229_44
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "20261230_45"
down_revision = "20261229_44"
branch_labels = None
depends_on = None


def _table(name: str) -> bool:
    return inspect(op.get_bind()).has_table(name)


def _cols(name: str) -> set[str]:
    return {c["name"] for c in inspect(op.get_bind()).get_columns(name)}


def _add(table: str, column: sa.Column) -> None:
    if _table(table) and column.name not in _cols(table):
        with op.batch_alter_table(table, recreate="auto") as batch:
            batch.add_column(column)


def _index(table: str, name: str, columns: list[str], unique: bool = False, sqlite_where=None) -> None:
    if _table(table):
        existing = {x["name"] for x in inspect(op.get_bind()).get_indexes(table)}
        if name not in existing:
            op.create_index(name, table, columns, unique=unique, sqlite_where=sqlite_where)


def upgrade() -> None:
    bind = op.get_bind()

    # Preserve legacy mentorship rows while adapting their lifecycle fields.
    if _table("faculty_mentorships"):
        if "is_active" not in _cols("faculty_mentorships"):
            _add("faculty_mentorships", sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()))
        if "assigned_at" not in _cols("faculty_mentorships"):
            _add("faculty_mentorships", sa.Column("assigned_at", sa.TIMESTAMP(), nullable=True, server_default=sa.func.now()))
        if "ended_at" not in _cols("faculty_mentorships"):
            _add("faculty_mentorships", sa.Column("ended_at", sa.TIMESTAMP(), nullable=True))
        if "assigned_by_account_id" not in _cols("faculty_mentorships"):
            _add("faculty_mentorships", sa.Column("assigned_by_account_id", sa.String(36), nullable=True))
        if "status" in _cols("faculty_mentorships"):
            bind.execute(sa.text(
                "UPDATE faculty_mentorships SET is_active = CASE WHEN lower(status) = 'active' THEN 1 ELSE 0 END"
            ))
        _index("faculty_mentorships", "ix_faculty_mentorships_tenant_student_active",
               ["institution_id", "student_id", "is_active"])
        _index("faculty_mentorships", "ix_faculty_mentorships_tenant_faculty",
               ["institution_id", "faculty_id"])
        if bind.dialect.name == "sqlite":
            _index("faculty_mentorships", "uq_active_primary_mentor", ["institution_id", "student_id"],
                   unique=True, sqlite_where=sa.text("is_active = 1 AND is_primary = 1"))

    # Keep imported provider rows unassigned. New tenant publishers set institution_id.
    _add("internship_providers", sa.Column("institution_id", sa.String(36), nullable=True))
    _add("internship_opportunities", sa.Column("institution_id", sa.String(36), nullable=True))
    _add("internship_daily_logs", sa.Column("participation_id", sa.Integer(), nullable=True))
    _add("internship_daily_logs", sa.Column("log_date", sa.Date(), nullable=True))
    _add("internship_daily_logs", sa.Column("institution_id", sa.String(36), nullable=True))

    if not _table("internship_participations"):
        op.create_table(
            "internship_participations",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("application_id", sa.String(36), sa.ForeignKey("internship_applications.id", ondelete="RESTRICT"), nullable=False, unique=True),
            sa.Column("placement_id", sa.String(36), sa.ForeignKey("internship_placements.id", ondelete="RESTRICT"), nullable=False, unique=True),
            sa.Column("student_id", sa.Integer(), sa.ForeignKey("student_profiles.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("provider_id", sa.String(36), sa.ForeignKey("internship_providers.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("starts_on", sa.Date(), nullable=False),
            sa.Column("ends_on", sa.Date(), nullable=False),
            sa.Column("status", sa.String(20), nullable=False, server_default="active"),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
        )
    _index("internship_participations", "ix_internship_participations_tenant_student", ["institution_id", "student_id"])

    if not _table("industry_mentor_assignments"):
        op.create_table(
            "industry_mentor_assignments",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("participation_id", sa.Integer(), sa.ForeignKey("internship_participations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("mentor_account_id", sa.String(36), sa.ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("assigned_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.Column("ended_at", sa.TIMESTAMP(), nullable=True),
        )
    _index("industry_mentor_assignments", "ix_industry_mentor_assignments_participation_active", ["participation_id", "is_active"])
    _index("industry_mentor_assignments", "ix_industry_mentor_assignments_mentor_active", ["mentor_account_id", "is_active"])

    if not _table("internship_weekly_feedback"):
        op.create_table(
            "internship_weekly_feedback",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("participation_id", sa.Integer(), sa.ForeignKey("internship_participations.id", ondelete="CASCADE"), nullable=False),
            sa.Column("week_number", sa.Integer(), nullable=False),
            sa.Column("week_start", sa.Date(), nullable=False),
            sa.Column("reviewer_type", sa.String(24), nullable=False),
            sa.Column("reviewer_account_id", sa.String(36), sa.ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("mentor_account_id", sa.String(36), sa.ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=True),
            sa.Column("overall_rating", sa.Numeric(4, 2)),
            sa.Column("attendance_rating", sa.Integer()),
            sa.Column("technical_rating", sa.Integer()),
            sa.Column("communication_rating", sa.Integer()),
            sa.Column("strengths", sa.Text()),
            sa.Column("improvement_areas", sa.Text()),
            sa.Column("feedback_text", sa.Text()),
            sa.Column("status", sa.String(20), nullable=False, server_default="draft"),
            sa.Column("submitted_at", sa.TIMESTAMP()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("reviewer_type IN ('student_self','faculty_mentor','industry_mentor')", name="ck_weekly_feedback_reviewer_type"),
            sa.CheckConstraint("week_number > 0", name="ck_weekly_feedback_week_positive"),
            sa.CheckConstraint("overall_rating IS NULL OR (overall_rating >= 0 AND overall_rating <= 5)", name="ck_weekly_feedback_overall_rating"),
        )
    _index("internship_weekly_feedback", "ix_weekly_feedback_participation_week", ["participation_id", "week_number"])
    _index("internship_daily_logs", "uq_participation_log_date", ["participation_id", "log_date"], unique=True)


def downgrade() -> None:
    # Forward-only compatibility: adopted legacy rows and audit history are retained.
    pass
