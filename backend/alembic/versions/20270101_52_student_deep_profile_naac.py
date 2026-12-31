"""Add deep student profile and tenant-scoped NAAC evidence."""
from alembic import op
import sqlalchemy as sa

revision = "20270101_52"
down_revision = "20261231_51"
branch_labels = None
depends_on = None

def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    columns = {item["name"] for item in inspector.get_columns("student_profiles")}
    additions = [
        ("abc_id", sa.String(80)),
        ("admission_year", sa.Integer()),
        ("learner_tier", sa.String(24), "standard"),
        ("career_track", sa.String(40)),
        ("headline", sa.String(255)),
        ("certifications_json", sa.JSON()),
        ("projects_json", sa.JSON()),
        ("profile_completeness_pct", sa.Integer(), "0"),
    ]
    with op.batch_alter_table("student_profiles", recreate="auto") as batch:
        for item in additions:
            name, column_type, *default = item
            if name not in columns:
                kwargs = {"nullable": True}
                if default:
                    kwargs = {"nullable": False, "server_default": default[0]}
                batch.add_column(sa.Column(name, column_type, **kwargs))
    if not inspector.has_table("student_semester_performance"):
        op.create_table(
            "student_semester_performance",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.Integer(), sa.ForeignKey("students.id", ondelete="CASCADE"), nullable=False),
            sa.Column("semester_number", sa.Integer(), nullable=False),
            sa.Column("sgpa", sa.Float()),
            sa.Column("credits_earned", sa.Float(), nullable=False, server_default="0"),
            sa.Column("attendance_pct", sa.Float()),
            sa.Column("backlog_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("recorded_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("institution_id", "student_id", "semester_number", name="uq_student_semester_performance"),
        )
        op.create_index("ix_student_semester_performance_tenant_student_semester", "student_semester_performance", ["institution_id", "student_id", "semester_number"])
    if not inspector.has_table("naac_student_records"):
        op.create_table(
            "naac_student_records",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.Integer(), sa.ForeignKey("students.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("naac_criterion", sa.String(48), nullable=False),
            sa.Column("academic_year", sa.String(16), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("issuing_body_or_journal", sa.String(255), nullable=False),
            sa.Column("level", sa.String(20), nullable=False),
            sa.Column("outcome_or_score", sa.String(255)),
            sa.Column("event_date", sa.Date(), nullable=False),
            sa.Column("storage_file_id", sa.String(36), sa.ForeignKey("storage_files.id", ondelete="RESTRICT")),
            sa.Column("sha256_hash", sa.String(64)),
            sa.Column("dvv_status", sa.String(24), nullable=False, server_default="pending_mentor"),
            sa.Column("verified_by_faculty_id", sa.Integer(), sa.ForeignKey("faculty.id", ondelete="SET NULL")),
            sa.Column("verified_at", sa.TIMESTAMP()),
            sa.Column("remarks", sa.Text()),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("naac_criterion IN ('1.3.2_experiential_learning','3.3_research_publication','3.4_extension_outreach','5.1_capability_enhancement','5.2_higher_education_exam','5.3_awards_sports_cultural')", name="ck_naac_student_criterion"),
            sa.CheckConstraint("level IN ('institutional','state','national','international')", name="ck_naac_student_level"),
            sa.CheckConstraint("dvv_status IN ('pending_mentor','mentor_verified','iqac_approved','rejected')", name="ck_naac_student_dvv_status"),
        )
        op.create_index("ix_naac_student_tenant_criterion_year_status", "naac_student_records", ["institution_id", "naac_criterion", "academic_year", "dvv_status"])
        op.create_index("ix_naac_student_tenant_student", "naac_student_records", ["institution_id", "student_id"])
    if not inspector.has_table("naac_sss_responses"):
        op.create_table(
            "naac_sss_responses",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("student_id", sa.Integer(), sa.ForeignKey("students.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("academic_year", sa.String(16), nullable=False),
            *[sa.Column(name, sa.Integer(), nullable=False) for name in ("teaching_learning_score","mentoring_support_score","internship_exposure_score","ict_infrastructure_score","overall_satisfaction_score")],
            sa.Column("qualitative_feedback", sa.Text()),
            sa.Column("submitted_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.UniqueConstraint("institution_id", "student_id", "academic_year", name="uq_naac_sss_student_year"),
            *[sa.CheckConstraint(f"{name} BETWEEN 1 AND 5", name=f"ck_naac_sss_{name}") for name in ("teaching_learning_score","mentoring_support_score","internship_exposure_score","ict_infrastructure_score","overall_satisfaction_score")],
        )
        op.create_index("ix_naac_sss_tenant_year", "naac_sss_responses", ["institution_id", "academic_year"])
    if not inspector.has_table("naac_faculty_activities"):
        op.create_table(
            "naac_faculty_activities",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("institution_id", sa.String(36), sa.ForeignKey("institutions.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("faculty_id", sa.Integer(), sa.ForeignKey("faculty.id", ondelete="RESTRICT"), nullable=False),
            sa.Column("naac_criterion", sa.String(48), nullable=False),
            sa.Column("academic_year", sa.String(16), nullable=False),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("beneficiary_count", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("description", sa.Text()),
            sa.Column("storage_file_id", sa.String(36), sa.ForeignKey("storage_files.id", ondelete="RESTRICT")),
            sa.Column("sha256_hash", sa.String(64)),
            sa.Column("event_date", sa.Date(), nullable=False),
            sa.Column("created_at", sa.TIMESTAMP(), nullable=False, server_default=sa.func.now()),
            sa.CheckConstraint("naac_criterion IN ('2.2.1_remedial_advanced_sessions','2.3.2_ict_teaching_innovation','2.3.3_mentor_mentee_register','3.3_faculty_publication_patent','3.5_industry_mou_linkage','6.3_fdp_workshop')", name="ck_naac_faculty_criterion"),
        )
        op.create_index("ix_naac_faculty_tenant_faculty_criterion_year", "naac_faculty_activities", ["institution_id", "faculty_id", "naac_criterion", "academic_year"])

def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for table in ("naac_faculty_activities", "naac_sss_responses", "naac_student_records", "student_semester_performance"):
        if inspector.has_table(table):
            op.drop_table(table)
    columns = {item["name"] for item in inspector.get_columns("student_profiles")}
    with op.batch_alter_table("student_profiles", recreate="auto") as batch:
        for name in ("profile_completeness_pct", "projects_json", "certifications_json", "headline", "career_track", "learner_tier", "admission_year", "abc_id"):
            if name in columns:
                batch.drop_column(name)
