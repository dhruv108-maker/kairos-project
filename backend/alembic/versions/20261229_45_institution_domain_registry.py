"""Allow system-curated institution records without a creator account.

Revision ID: 20261229_45
Revises: 20261229_44
"""
from alembic import op
import sqlalchemy as sa

revision = "20261229_45"
down_revision = "20261229_44"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("institutions") as batch:
        batch.alter_column(
            "created_by_account_id",
            existing_type=sa.String(length=36),
            nullable=True,
        )


def downgrade() -> None:
    bind = op.get_bind()
    seeded_without_creator = bind.execute(
        sa.text("SELECT COUNT(*) FROM institutions WHERE created_by_account_id IS NULL")
    ).scalar_one()
    if seeded_without_creator:
        raise RuntimeError(
            "Cannot downgrade while system-curated institutions have no creator account."
        )
    with op.batch_alter_table("institutions") as batch:
        batch.alter_column(
            "created_by_account_id",
            existing_type=sa.String(length=36),
            nullable=False,
        )
