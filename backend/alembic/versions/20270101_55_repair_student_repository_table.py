"""Repair missing student repository table on databases with migration drift.

The original faculty-tools migration creates this table. Some databases may
already be stamped at or beyond that revision while the table is absent.
This forward-only repair restores the ORM schema without touching existing
repository records or other tables.
"""
from alembic import op
import sqlalchemy as sa


revision = "20270101_55"
down_revision = "20270101_54"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("student_repository_items"):
        op.create_table(
            "student_repository_items",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column(
                "institution_id",
                sa.String(length=36),
                sa.ForeignKey("institutions.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column(
                "student_id",
                sa.BigInteger().with_variant(sa.Integer(), "sqlite"),
                sa.ForeignKey("students.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column(
                "uploaded_by_account_id",
                sa.String(length=36),
                sa.ForeignKey("accounts.id", ondelete="RESTRICT"),
                nullable=False,
            ),
            sa.Column("uploaded_by_role", sa.String(length=24), nullable=False),
            sa.Column("folder_category", sa.String(length=32), nullable=False),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column(
                "storage_file_id",
                sa.String(length=36),
                sa.ForeignKey("storage_files.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("external_link", sa.String(length=2048), nullable=True),
            sa.Column("sha256_hash", sa.String(length=64), nullable=True),
            sa.Column(
                "is_verified_by_faculty",
                sa.Boolean(),
                nullable=False,
                server_default=sa.false(),
            ),
            sa.Column(
                "created_at",
                sa.TIMESTAMP(),
                nullable=False,
                server_default=sa.func.now(),
            ),
            sa.CheckConstraint(
                "uploaded_by_role IN ('student','faculty_mentor','institute_admin')",
                name="ck_student_repository_uploader_role",
            ),
            sa.CheckConstraint(
                "folder_category IN ('resumes_cv','internship_reports','certificates_offers','mentoring_notes','project_artifacts')",
                name="ck_student_repository_folder",
            ),
        )

    existing_indexes = {
        index["name"]
        for index in sa.inspect(bind).get_indexes("student_repository_items")
    }
    if "ix_student_repository_tenant_student_folder" not in existing_indexes:
        op.create_index(
            "ix_student_repository_tenant_student_folder",
            "student_repository_items",
            ["institution_id", "student_id", "folder_category"],
        )
    for column in ("institution_id", "student_id"):
        index_name = f"ix_student_repository_items_{column}"
        existing_indexes = {
            index["name"]
            for index in sa.inspect(bind).get_indexes("student_repository_items")
        }
        if index_name not in existing_indexes:
            op.create_index(index_name, "student_repository_items", [column])


def downgrade() -> None:
    # Keep this repair non-destructive. The original faculty-tools migration
    # owns table removal; a repair downgrade must not delete uploaded resumes.
    pass
