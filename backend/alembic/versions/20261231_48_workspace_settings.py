"""Extend account preferences and editable profile metadata for workspace settings."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect

revision = "20261231_48"
down_revision = "20261230_47"
branch_labels = None
depends_on = None


def _columns(table: str) -> set[str]:
    inspector = inspect(op.get_bind())
    if not inspector.has_table(table):
        return set()
    return {column["name"] for column in inspector.get_columns(table)}


def _add(table: str, column: sa.Column) -> None:
    if table in inspect(op.get_bind()).get_table_names() and column.name not in _columns(table):
        with op.batch_alter_table(table, recreate="auto") as batch:
            batch.add_column(column)


def upgrade() -> None:
    _add("user_preferences", sa.Column("preferences_json", sa.JSON(), nullable=True))
    _add("accounts", sa.Column("timezone", sa.String(64), nullable=True))
    _add("student_profiles", sa.Column("skills", sa.JSON(), nullable=True))
    _add("faculty", sa.Column("office_hours", sa.String(500), nullable=True))
    _add("faculty", sa.Column("specialization", sa.String(255), nullable=True))


def downgrade() -> None:
    for table, column in (
        ("faculty", "specialization"),
        ("faculty", "office_hours"),
        ("student_profiles", "skills"),
        ("accounts", "timezone"),
        ("user_preferences", "preferences_json"),
    ):
        if column in _columns(table):
            with op.batch_alter_table(table, recreate="auto") as batch:
                batch.drop_column(column)
