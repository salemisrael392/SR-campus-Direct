
"""Associate survey submissions with a campus.

The campus_id is nullable to preserve existing survey submissions.
New mapping submissions will be required to reference a campus.
"""

from alembic import op
import sqlalchemy as sa


revision = "0009_survey_submission_campus"
down_revision = "0008_campus_map_geometry"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "survey_submissions",
        sa.Column("campus_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.create_foreign_key(
        "survey_submissions_campus_id_fkey",
        "survey_submissions",
        "campuses",
        ["campus_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )

    op.create_index(
        "ix_survey_submissions_campus_id",
        "survey_submissions",
        ["campus_id"],
        schema="public",
    )


def downgrade() -> None:
    op.drop_index(
        "ix_survey_submissions_campus_id",
        table_name="survey_submissions",
        schema="public",
    )

    op.drop_constraint(
        "survey_submissions_campus_id_fkey",
        "survey_submissions",
        schema="public",
        type_="foreignkey",
    )

    op.drop_column(
        "survey_submissions",
        "campus_id",
        schema="public",
    )
