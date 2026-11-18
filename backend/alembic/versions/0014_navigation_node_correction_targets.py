"""Allow navigation nodes as survey correction targets."""

from alembic import op


revision = "0014_nav_node_correction_targets"
down_revision = "0013_survey_navigation_node_type"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint(
        "survey_submissions_target_feature_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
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
            'entrance',
            'navigation_node'
        )
        """,
        schema="public",
    )


def downgrade() -> None:
    op.drop_constraint(
        "survey_submissions_target_feature_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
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
