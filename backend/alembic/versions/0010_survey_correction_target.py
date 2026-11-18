"""Add explicit targets for campus map corrections."""

from alembic import op
import sqlalchemy as sa


revision = "0010_survey_correction_target"
down_revision = "0009_survey_submission_campus"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "survey_submissions",
        sa.Column("target_feature_type", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("target_feature_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_target_feature_type_check",
        "survey_submissions",
        """
        target_feature_type IS NULL
        OR target_feature_type IN (
            'place',
            'building',
            'room',
            'facility',
            'pathway',
            'entrance'
        )
        """,
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_target_feature_pair_check",
        "survey_submissions",
        """
        (target_feature_type IS NULL AND target_feature_id IS NULL)
        OR
        (target_feature_type IS NOT NULL AND target_feature_id IS NOT NULL)
        """,
        schema="public",
    )

    op.create_index(
        "survey_submissions_target_feature_idx",
        "survey_submissions",
        ["target_feature_type", "target_feature_id"],
        schema="public",
    )


def downgrade() -> None:
    op.drop_index(
        "survey_submissions_target_feature_idx",
        table_name="survey_submissions",
        schema="public",
    )

    op.drop_constraint(
        "survey_submissions_target_feature_pair_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.drop_constraint(
        "survey_submissions_target_feature_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.drop_column(
        "survey_submissions",
        "target_feature_id",
        schema="public",
    )

    op.drop_column(
        "survey_submissions",
        "target_feature_type",
        schema="public",
    )
