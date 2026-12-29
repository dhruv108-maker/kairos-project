"""Link Griffin workspaces and structured results to confirmed placements.

Revision ID: 20261229_44
Revises: 20261229_43
"""
from alembic import op
import sqlalchemy as sa

revision = "20261229_44"
down_revision = "20261229_43"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("griffin_workspace_records") as batch:
        batch.add_column(sa.Column("placement_id", sa.String(36), nullable=True))
        batch.add_column(sa.Column("student_profile_id", sa.BigInteger(), nullable=True))
        batch.add_column(sa.Column("institution_id", sa.String(36), nullable=True))
        batch.add_column(sa.Column("linkage_status", sa.String(20), nullable=False, server_default="UNLINKED"))
        batch.create_foreign_key("fk_griffin_workspace_placement", "internship_placements", ["placement_id"], ["id"], ondelete="SET NULL")
        batch.create_foreign_key("fk_griffin_workspace_student", "student_profiles", ["student_profile_id"], ["id"], ondelete="SET NULL")
        batch.create_foreign_key("fk_griffin_workspace_institution", "institutions", ["institution_id"], ["id"], ondelete="SET NULL")
        batch.create_index("ix_griffin_workspace_records_placement_id", ["placement_id"])
        batch.create_index("ix_griffin_workspace_records_student_profile_id", ["student_profile_id"])
        batch.create_index("ix_griffin_workspace_records_institution_id", ["institution_id"])

    op.create_table(
        "student_griffin_assessments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("student_profile_id", sa.BigInteger(), sa.ForeignKey("student_profiles.id", ondelete="CASCADE"), nullable=False),
        sa.Column("placement_id", sa.String(36), sa.ForeignKey("internship_placements.id", ondelete="RESTRICT"), nullable=False),
        sa.Column("workspace_record_id", sa.String(36), sa.ForeignKey("griffin_workspace_records.id", ondelete="CASCADE"), nullable=False, unique=True),
        sa.Column("griffin_job_id", sa.String(128), nullable=False, unique=True),
        sa.Column("overall_score", sa.Numeric(6, 2), nullable=True),
        sa.Column("feedback", sa.Text(), nullable=True),
        sa.Column("competency_tags", sa.JSON(), nullable=True),
        sa.Column("raw_result", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_student_griffin_assessments_student_profile_id", "student_griffin_assessments", ["student_profile_id"])
    op.create_index("ix_student_griffin_assessments_placement_id", "student_griffin_assessments", ["placement_id"])


def downgrade() -> None:
    op.drop_table("student_griffin_assessments")
    with op.batch_alter_table("griffin_workspace_records") as batch:
        batch.drop_index("ix_griffin_workspace_records_institution_id")
        batch.drop_index("ix_griffin_workspace_records_student_profile_id")
        batch.drop_index("ix_griffin_workspace_records_placement_id")
        batch.drop_constraint("fk_griffin_workspace_institution", type_="foreignkey")
        batch.drop_constraint("fk_griffin_workspace_student", type_="foreignkey")
        batch.drop_constraint("fk_griffin_workspace_placement", type_="foreignkey")
        batch.drop_column("linkage_status")
        batch.drop_column("institution_id")
        batch.drop_column("student_profile_id")
        batch.drop_column("placement_id")
