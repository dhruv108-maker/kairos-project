"""Add student-managed and faculty-shared application tracker records.

Revision ID: 20261223_40
Revises: 20261223_39
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import mysql

revision = "20261223_40"
down_revision = "20261223_39"
branch_labels = None
depends_on = None


def upgrade() -> None:
    if not sa.inspect(op.get_bind()).has_table("student_application_tracker"):
        bigint_id = sa.BigInteger().with_variant(mysql.BIGINT(unsigned=True), "mysql")
        op.create_table(
            "student_application_tracker",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("student_profile_id", bigint_id, sa.ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False),
            sa.Column("source_type", sa.String(24), nullable=False),
            sa.Column("opportunity_id", sa.String(36), sa.ForeignKey("internship_opportunities.id", ondelete="SET NULL")),
            sa.Column("shared_by_faculty_id", bigint_id, sa.ForeignKey("faculty.id", ondelete="SET NULL")),
            sa.Column("created_by_account_id", bigint_id, sa.ForeignKey("accounts.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("organization", sa.String(255), nullable=False),
            sa.Column("role_title", sa.String(255), nullable=False),
            sa.Column("location", sa.String(150)),
            sa.Column("application_url", sa.String(2048)),
            sa.Column("reference_id", sa.String(120)),
            sa.Column("application_channel", sa.String(120)),
            sa.Column("application_date", sa.Date()),
            sa.Column("status", sa.String(32), nullable=False, server_default="SHARED"),
            sa.Column("latest_update", sa.String(500)),
            sa.Column("notes", sa.Text()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_student_application_tracker_student_date", "student_application_tracker", ["student_profile_id", "application_date"])
        op.create_index("ix_student_application_tracker_shared_by", "student_application_tracker", ["shared_by_faculty_id"])


def downgrade() -> None:
    if sa.inspect(op.get_bind()).has_table("student_application_tracker"):
        op.drop_table("student_application_tracker")
