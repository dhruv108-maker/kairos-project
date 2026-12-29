"""Align internship application status enum with canonical and legacy states.

Revision ID: 20261223_41
Revises: 20261223_40
"""
from alembic import op
import sqlalchemy as sa

revision = "20261223_41"
down_revision = "20261223_40"
branch_labels = None
depends_on = None

APPLICATION_STATUS_ENUM = (
    "APPLIED",
    "SUBMITTED",
    "UNDER_REVIEW",
    "SHORTLISTED",
    "ACCEPTED",
    "OFFERED",
    "REJECTED",
    "WITHDRAWN",
)


def _mysql_enum(values: tuple[str, ...], default: str) -> str:
    choices = ", ".join("'" + value + "'" for value in values)
    return (
        "ALTER TABLE internship_applications "
        f"MODIFY COLUMN status ENUM({choices}) NOT NULL DEFAULT '{default}'"
    )


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "mysql":
        op.execute(_mysql_enum(APPLICATION_STATUS_ENUM, "APPLIED"))
    elif bind.dialect.name == "sqlite":
        return
    else:
        raise RuntimeError(f"Unsupported database dialect: {bind.dialect.name}")


def downgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name != "mysql":
        return

    # Never discard rows that use values introduced by this migration.
    unsupported = bind.execute(
        sa.text(
            "SELECT COUNT(*) FROM internship_applications "
            "WHERE status IN ('APPLIED', 'OFFERED')"
        )
    ).scalar_one()
    if unsupported:
        raise RuntimeError(
            "Cannot downgrade application statuses while APPLIED or OFFERED records exist."
        )

    legacy_values = (
        "SUBMITTED",
        "UNDER_REVIEW",
        "SHORTLISTED",
        "ACCEPTED",
        "REJECTED",
        "WITHDRAWN",
    )
    op.execute(_mysql_enum(legacy_values, "SUBMITTED"))
