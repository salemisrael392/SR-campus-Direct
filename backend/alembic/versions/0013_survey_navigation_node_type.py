"""Add navigation node type to survey submissions."""

from alembic import op
import sqlalchemy as sa


revision = "0013_survey_navigation_node_type"
down_revision = "0012_navigation_node_surveys"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "survey_submissions",
        sa.Column("node_type", sa.Text(), nullable=True),
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_node_type_check",
        "survey_submissions",
        """
        node_type IS NULL OR node_type IN (
            'entrance',
            'junction',
            'doorway',
            'access_point'
        )
        """,
        schema="public",
    )


def downgrade() -> None:
    op.drop_constraint(
        "survey_submissions_node_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )
    op.drop_column(
        "survey_submissions",
        "node_type",
        schema="public",
    )
