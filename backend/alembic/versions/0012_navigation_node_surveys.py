"""Enable navigation node survey submissions and publication tracking."""

from alembic import op
import sqlalchemy as sa


revision = "0012_navigation_node_surveys"
down_revision = "0011_pathway_survey_connections"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Allow navigation nodes as a survey feature type.
    op.drop_constraint(
        "survey_submissions_feature_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.create_check_constraint(
        "survey_submissions_feature_type_check",
        "survey_submissions",
        """
        feature_type IN (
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

    # Track the route node created when a navigation-node
    # survey submission is approved.
    op.add_column(
        "survey_submissions",
        sa.Column("published_route_node_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.create_foreign_key(
        "survey_submissions_published_route_node_fkey",
        "survey_submissions",
        "route_nodes",
        ["published_route_node_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )


def downgrade() -> None:
    op.drop_constraint(
        "survey_submissions_published_route_node_fkey",
        "survey_submissions",
        schema="public",
        type_="foreignkey",
    )

    op.drop_column(
        "survey_submissions",
        "published_route_node_id",
        schema="public",
    )

    op.drop_constraint(
        "survey_submissions_feature_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.create_check_constraint(
        "survey_submissions_feature_type_check",
        "survey_submissions",
        """
        feature_type IN (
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
