"""Add navigation connection and accessibility data to pathway surveys."""

from alembic import op
import sqlalchemy as sa


revision = "0011_pathway_survey_connections"
down_revision = "0010_survey_correction_target"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Optional references to existing navigation nodes.
    # When either is absent, the publication process can create
    # the missing endpoint node from the submitted LineString.
    op.add_column(
        "survey_submissions",
        sa.Column("pathway_start_node_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("pathway_end_node_id", sa.Text(), nullable=True),
        schema="public",
    )

    # Routing and accessibility properties.
    op.add_column(
        "survey_submissions",
        sa.Column("pathway_traversal_type", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("pathway_accessible", sa.Boolean(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("pathway_covered", sa.Boolean(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("pathway_indoor", sa.Boolean(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("pathway_stair_free", sa.Boolean(), nullable=True),
        schema="public",
    )

    # Ensure referenced nodes exist.
    op.create_foreign_key(
        "survey_submissions_pathway_start_node_fkey",
        "survey_submissions",
        "route_nodes",
        ["pathway_start_node_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="RESTRICT",
    )

    op.create_foreign_key(
        "survey_submissions_pathway_end_node_fkey",
        "survey_submissions",
        "route_nodes",
        ["pathway_end_node_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="RESTRICT",
    )

    op.create_check_constraint(
        "survey_submissions_pathway_distinct_nodes_check",
        "survey_submissions",
        """
        pathway_start_node_id IS NULL
        OR pathway_end_node_id IS NULL
        OR pathway_start_node_id <> pathway_end_node_id
        """,
        schema="public",
    )

    op.create_check_constraint(
        "survey_submissions_pathway_traversal_type_check",
        "survey_submissions",
        """
        pathway_traversal_type IS NULL
        OR length(trim(pathway_traversal_type)) > 0
        """,
        schema="public",
    )


def downgrade() -> None:
    op.drop_constraint(
        "survey_submissions_pathway_traversal_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.drop_constraint(
        "survey_submissions_pathway_distinct_nodes_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.drop_constraint(
        "survey_submissions_pathway_end_node_fkey",
        "survey_submissions",
        schema="public",
        type_="foreignkey",
    )

    op.drop_constraint(
        "survey_submissions_pathway_start_node_fkey",
        "survey_submissions",
        schema="public",
        type_="foreignkey",
    )

    for column in (
        "pathway_stair_free",
        "pathway_indoor",
        "pathway_covered",
        "pathway_accessible",
        "pathway_traversal_type",
        "pathway_end_node_id",
        "pathway_start_node_id",
    ):
        op.drop_column(
            "survey_submissions",
            column,
            schema="public",
        )
