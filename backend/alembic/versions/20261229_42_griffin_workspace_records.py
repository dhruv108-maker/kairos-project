"""Persist Griffin workspaces and evaluation result snapshots.

Revision ID: 20261229_42
Revises: 20261223_41
"""
from alembic import op
import sqlalchemy as sa

revision = "20261229_42"
down_revision = "20261223_41"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "griffin_workspace_records",
        sa.Column("id", sa.String(length=36), primary_key=True),
        sa.Column("owner_account_id", sa.BigInteger(), sa.ForeignKey("accounts.id", ondelete="CASCADE"), nullable=False),
        sa.Column("griffin_workspace_id", sa.String(length=128), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False, server_default="CREATED"),
        sa.Column("curriculum", sa.JSON(), nullable=True),
        sa.Column("reports", sa.JSON(), nullable=True),
        sa.Column("griffin_job_id", sa.String(length=128), nullable=True),
        sa.Column("results", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
    )
    op.create_index("ix_griffin_workspace_records_owner_account_id", "griffin_workspace_records", ["owner_account_id"])
    op.create_index("ix_griffin_workspace_records_griffin_workspace_id", "griffin_workspace_records", ["griffin_workspace_id"], unique=True)
    op.create_index("ix_griffin_workspace_records_status", "griffin_workspace_records", ["status"])
    op.create_index("ix_griffin_workspace_records_griffin_job_id", "griffin_workspace_records", ["griffin_job_id"])


def downgrade() -> None:
    op.drop_table("griffin_workspace_records")
