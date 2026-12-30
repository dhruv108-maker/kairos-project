"""Enforce append-only audit events in SQLite.

Revision ID: 20261230_46
Revises: 20261230_45
"""
from alembic import op
from sqlalchemy.engine import Connection

revision = "20261230_46"
down_revision = "20261230_45"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind: Connection = op.get_bind()
    if bind.dialect.name != "sqlite":
        return

    op.execute("""
        CREATE TRIGGER IF NOT EXISTS trg_audit_no_update
        BEFORE UPDATE ON audit_events
        BEGIN
            SELECT RAISE(ABORT, 'append-only');
        END
    """)
    op.execute("""
        CREATE TRIGGER IF NOT EXISTS trg_audit_no_delete
        BEFORE DELETE ON audit_events
        BEGIN
            SELECT RAISE(ABORT, 'append-only');
        END
    """)


def downgrade() -> None:
    bind: Connection = op.get_bind()
    if bind.dialect.name != "sqlite":
        return

    op.execute("DROP TRIGGER IF EXISTS trg_audit_no_update")
    op.execute("DROP TRIGGER IF EXISTS trg_audit_no_delete")
