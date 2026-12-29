"""Add institution-approved placement confirmation lifecycle.

Revision ID: 20261229_43
Revises: 20261229_42
"""
from alembic import op
import sqlalchemy as sa

revision = "20261229_43"
down_revision = "20261229_42"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("internship_placements") as batch:
        batch.alter_column(
            "status", existing_type=sa.Enum("ONGOING", "COMPLETED", "TERMINATED", name="internship_placement_status"),
            type_=sa.String(length=32), existing_nullable=False, existing_server_default="ONGOING",
            server_default="PENDING_CONFIRMATION",
        )
        batch.alter_column("start_date", existing_type=sa.Date(), nullable=True)
        batch.alter_column("end_date", existing_type=sa.Date(), nullable=True)
        batch.add_column(sa.Column("institution_id", sa.String(length=36), nullable=True))
        batch.create_foreign_key(
            "fk_internship_placements_institution_id_institutions",
            "institutions", ["institution_id"], ["id"], ondelete="RESTRICT",
        )
        batch.create_index("ix_internship_placements_institution_id", ["institution_id"])

    # Backfill tenant ownership from each student's authoritative department/school.
    op.execute(sa.text("""
        UPDATE internship_placements
        SET institution_id = (
            SELECT s.institution_id
            FROM student_profiles sp
            JOIN departments d ON d.id = sp.department_id
            JOIN schools s ON s.id = d.school_id
            WHERE sp.id = internship_placements.student_id
        )
        WHERE institution_id IS NULL
          AND EXISTS (
            SELECT 1 FROM student_profiles sp
            JOIN departments d ON d.id = sp.department_id
            JOIN schools s ON s.id = d.school_id
            WHERE sp.id = internship_placements.student_id
              AND s.institution_id IS NOT NULL
          )
    """))
    # Existing ONGOING placements remain active under the new state vocabulary.
    op.execute(sa.text("""
        UPDATE internship_placements SET status = 'ACTIVE' WHERE status = 'ONGOING'
    """))


def downgrade() -> None:
    # Refuse to silently collapse pending/active records into the legacy enum.
    op.execute(sa.text("""
        UPDATE internship_placements SET status = 'ONGOING'
        WHERE status IN ('ACTIVE', 'PENDING_CONFIRMATION')
    """))
    with op.batch_alter_table("internship_placements") as batch:
        batch.drop_index("ix_internship_placements_institution_id")
        batch.drop_constraint("fk_internship_placements_institution_id_institutions", type_="foreignkey")
        batch.drop_column("institution_id")
        batch.alter_column("start_date", existing_type=sa.Date(), nullable=False)
        batch.alter_column("end_date", existing_type=sa.Date(), nullable=False)
        batch.alter_column(
            "status", existing_type=sa.String(length=32),
            type_=sa.Enum("ONGOING", "COMPLETED", "TERMINATED", name="internship_placement_status"),
            existing_nullable=False, server_default="ONGOING",
        )
