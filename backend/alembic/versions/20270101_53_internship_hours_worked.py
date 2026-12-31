"""Persist internship duration used by student trajectory analysis."""
from alembic import op
import sqlalchemy as sa

revision = "20270101_53"
down_revision = "20270101_52"
branch_labels = None
depends_on = None


def upgrade() -> None:
    columns = {item["name"] for item in sa.inspect(op.get_bind()).get_columns("internship_daily_logs")}
    if "hours_worked" not in columns:
        with op.batch_alter_table("internship_daily_logs", recreate="auto") as batch:
            batch.add_column(sa.Column("hours_worked", sa.Numeric(7, 2), nullable=False, server_default="0"))


def downgrade() -> None:
    columns = {item["name"] for item in sa.inspect(op.get_bind()).get_columns("internship_daily_logs")}
    if "hours_worked" in columns:
        with op.batch_alter_table("internship_daily_logs", recreate="auto") as batch:
            batch.drop_column("hours_worked")
