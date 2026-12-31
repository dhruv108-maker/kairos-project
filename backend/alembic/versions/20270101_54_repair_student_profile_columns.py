"""Repair student profile extension columns on databases with drifted revisions.

Revision 52 introduced these columns. Some local databases were stamped or
partially migrated without the matching table changes, so this forward repair
adds only columns that are actually absent. The downgrade intentionally leaves
the repaired columns in place: removing them could destroy data created after
this repair on databases where revision 52 had already run.
"""
from alembic import op
import sqlalchemy as sa

revision = "20270101_54"
down_revision = "20270101_53"
branch_labels = None
depends_on = None


PROFILE_COLUMNS = (
    ("abc_id", sa.String(length=80), None),
    ("admission_year", sa.Integer(), None),
    ("learner_tier", sa.String(length=24), "standard"),
    ("career_track", sa.String(length=40), None),
    ("headline", sa.String(length=255), None),
    ("certifications_json", sa.JSON(), None),
    ("projects_json", sa.JSON(), None),
    ("profile_completeness_pct", sa.Integer(), "0"),
)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("student_profiles"):
        raise RuntimeError(
            "Cannot repair student profile columns: student_profiles table is missing. "
            "Run the base student schema migrations before this revision."
        )

    existing = {column["name"] for column in inspector.get_columns("student_profiles")}
    missing = [column for column in PROFILE_COLUMNS if column[0] not in existing]
    if not missing:
        return

    with op.batch_alter_table("student_profiles", recreate="auto") as batch:
        for name, column_type, default in missing:
            kwargs = {"nullable": True}
            if default is not None:
                kwargs = {"nullable": False, "server_default": default}
            batch.add_column(sa.Column(name, column_type, **kwargs))


def downgrade() -> None:
    # Deliberately non-destructive. See module docstring.
    pass
