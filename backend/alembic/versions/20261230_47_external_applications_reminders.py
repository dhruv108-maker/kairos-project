"""Add tenant-scoped student external applications and reminders."""
from alembic import op
import sqlalchemy as sa

revision = "20261230_47"
down_revision = "20261230_46"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if not inspector.has_table("student_external_applications"):
        op.create_table(
            "student_external_applications",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36),
                      sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                      sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("category", sa.String(32), nullable=False, server_default="foreign_institute"),
            sa.Column("organization_name", sa.String(255), nullable=False),
            sa.Column("country_or_location", sa.String(150)),
            sa.Column("program_or_role_title", sa.String(255), nullable=False),
            sa.Column("application_url", sa.String(2048)),
            sa.Column("contact_person_name", sa.String(180)),
            sa.Column("contact_email", sa.String(255)),
            sa.Column("status", sa.String(32), nullable=False, server_default="drafting"),
            sa.Column("applied_date", sa.Date()),
            sa.Column("deadline_date", sa.Date()),
            sa.Column("notes", sa.Text()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.Column("updated_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_external_apps_institution_id", "student_external_applications", ["institution_id"])
        op.create_index("ix_external_apps_student_id", "student_external_applications", ["student_id"])
        op.create_index("ix_external_apps_deadline_date", "student_external_applications", ["deadline_date"])
        op.create_index("ix_external_apps_institution_student_status", "student_external_applications",
                        ["institution_id", "student_id", "status"])
        op.create_index("ix_external_apps_institution_student_deadline", "student_external_applications",
                        ["institution_id", "student_id", "deadline_date"])

    inspector = sa.inspect(bind)
    if not inspector.has_table("student_application_reminders"):
        op.create_table(
            "student_application_reminders",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36),
                      sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                      sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("external_application_id", sa.String(36),
                      sa.ForeignKey("student_external_applications.id", ondelete="CASCADE"), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("reminder_type", sa.String(32), nullable=False, server_default="follow_up"),
            sa.Column("remind_at", sa.TIMESTAMP(), nullable=False),
            sa.Column("is_completed", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("completed_at", sa.TIMESTAMP()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
        )
        op.create_index("ix_app_reminders_institution_id", "student_application_reminders", ["institution_id"])
        op.create_index("ix_app_reminders_student_id", "student_application_reminders", ["student_id"])
        op.create_index("ix_app_reminders_external_application_id", "student_application_reminders", ["external_application_id"])
        op.create_index("ix_app_reminders_remind_at", "student_application_reminders", ["remind_at"])
        op.create_index("ix_app_reminders_institution_student_status_date", "student_application_reminders",
                        ["institution_id", "student_id", "is_completed", "remind_at"])


def downgrade() -> None:
    bind = op.get_bind()
    if sa.inspect(bind).has_table("student_application_reminders"):
        op.drop_table("student_application_reminders")
    if sa.inspect(bind).has_table("student_external_applications"):
        op.drop_table("student_external_applications")
