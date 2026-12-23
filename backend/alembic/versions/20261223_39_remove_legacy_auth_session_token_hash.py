"""Remove the obsolete legacy auth_sessions.token_hash unique key.

Revision ID: 20261223_39
Revises: 20261125_38

Some MySQL installations expose the legacy UNIQUE(token_hash) as a unique
index rather than through Inspector.get_indexes(). The earlier reconciliation
could therefore leave uq_auth_session_token_hash behind. New ORM inserts only
refresh_token_hash, causing MySQL to insert the legacy column's empty default
and reject every login after the first row.

This migration removes only unique indexes backed by the obsolete token_hash
column, then removes that column. Existing refresh_token_hash session data is
preserved.
"""
from alembic import op
import sqlalchemy as sa

revision = "20261223_39"
down_revision = "20261125_38"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("auth_sessions"):
        return

    columns = {column["name"] for column in inspector.get_columns("auth_sessions")}
    if "token_hash" not in columns:
        return

    # MySQL and TiDB represent UNIQUE constraints as indexes. Query the
    # authoritative metadata so this works regardless of SQLAlchemy inspector
    # classification and also handles installations with a renamed legacy key.
    indexes = bind.execute(
        sa.text(
            """
            SELECT DISTINCT INDEX_NAME
            FROM information_schema.STATISTICS
            WHERE TABLE_SCHEMA = DATABASE()
              AND TABLE_NAME = 'auth_sessions'
              AND COLUMN_NAME = 'token_hash'
              AND NON_UNIQUE = 0
              AND INDEX_NAME <> 'PRIMARY'
            """
        )
    ).scalars().all()

    for index_name in indexes:
        # Index names come from information_schema, not user input. Escape
        # backticks defensively before composing the MySQL DDL identifier.
        safe_name = str(index_name).replace("`", "``")
        op.execute(
            sa.text(
                f"ALTER TABLE auth_sessions DROP INDEX `{safe_name}`"
            )
        )

    # Do not drop or rewrite refresh_token_hash; it is the live session lookup
    # key used by the current ORM and refresh/logout endpoints.
    op.execute(sa.text("ALTER TABLE auth_sessions DROP COLUMN token_hash"))


def downgrade() -> None:
    raise RuntimeError(
        "This migration is intentionally irreversible. The legacy token_hash "
        "values are obsolete and cannot be reconstructed from refresh_token_hash."
    )
