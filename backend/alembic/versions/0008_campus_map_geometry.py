
"""Extend campus mapping with building footprints and pathway geometry.

Existing campus, building, floor, place and routing tables are reused.
Survey submissions gain support for real spatial features and publishing
references. Existing records are preserved.
"""

from alembic import op
import sqlalchemy as sa


revision = "0008_campus_map_geometry"
down_revision = "0007_survey_submissions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # ---------------------------------------------------------
    # 1. Building footprints
    # ---------------------------------------------------------
    op.execute("""
        ALTER TABLE public.buildings
        ADD COLUMN footprint geometry(MultiPolygon, 4326)
    """)

    op.execute("""
        ALTER TABLE public.buildings
        ADD CONSTRAINT buildings_footprint_valid_check
        CHECK (
            footprint IS NULL
            OR (
                ST_SRID(footprint) = 4326
                AND ST_IsValid(footprint)
                AND NOT ST_IsEmpty(footprint)
            )
        )
    """)

    # ---------------------------------------------------------
    # 2. Physical geometry for individual pathway segments
    # ---------------------------------------------------------
    op.execute("""
        ALTER TABLE public.route_edges
        ADD COLUMN path_geometry geometry(LineString, 4326)
    """)

    op.execute("""
        ALTER TABLE public.route_edges
        ADD CONSTRAINT route_edges_path_geometry_valid_check
        CHECK (
            path_geometry IS NULL
            OR (
                ST_SRID(path_geometry) = 4326
                AND ST_IsValid(path_geometry)
                AND NOT ST_IsEmpty(path_geometry)
            )
        )
    """)

    # Ensure route edges reference real navigation nodes.
    op.create_foreign_key(
        "route_edges_from_node_id_fkey",
        "route_edges",
        "route_nodes",
        ["from_node_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="CASCADE",
    )

    op.create_foreign_key(
        "route_edges_to_node_id_fkey",
        "route_edges",
        "route_nodes",
        ["to_node_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="CASCADE",
    )

    # ---------------------------------------------------------
    # 3. Survey submission feature types and geometry
    # ---------------------------------------------------------
    op.add_column(
        "survey_submissions",
        sa.Column(
            "feature_type",
            sa.Text(),
            nullable=False,
            server_default="place",
        ),
        schema="public",
    )

    op.execute("""
        ALTER TABLE public.survey_submissions
        ADD COLUMN geometry geometry(Geometry, 4326)
    """)

    op.add_column(
        "survey_submissions",
        sa.Column("target_building_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("target_floor_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("published_building_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("published_route_edge_id", sa.Text(), nullable=True),
        schema="public",
    )

    op.add_column(
        "survey_submissions",
        sa.Column("published_at", sa.DateTime(), nullable=True),
        schema="public",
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

    op.execute("""
        ALTER TABLE public.survey_submissions
        ADD CONSTRAINT survey_submissions_geometry_valid_check
        CHECK (
            geometry IS NULL
            OR (
                ST_SRID(geometry) = 4326
                AND ST_IsValid(geometry)
                AND NOT ST_IsEmpty(geometry)
                AND CASE feature_type
                    WHEN 'building' THEN
                        GeometryType(geometry) IN (
                            'POLYGON', 'MULTIPOLYGON'
                        )
                    WHEN 'pathway' THEN
                        GeometryType(geometry) = 'LINESTRING'
                    ELSE
                        GeometryType(geometry) = 'POINT'
                END
            )
        )
    """)

    # ---------------------------------------------------------
    # 4. Survey submission relationships
    # ---------------------------------------------------------
    op.create_foreign_key(
        "survey_submissions_target_building_fkey",
        "survey_submissions",
        "buildings",
        ["target_building_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )

    op.create_foreign_key(
        "survey_submissions_target_floor_fkey",
        "survey_submissions",
        "floors",
        ["target_floor_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )

    op.create_foreign_key(
        "survey_submissions_published_place_fkey",
        "survey_submissions",
        "places",
        ["published_place_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )

    op.create_foreign_key(
        "survey_submissions_published_building_fkey",
        "survey_submissions",
        "buildings",
        ["published_building_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )

    op.create_foreign_key(
        "survey_submissions_published_route_edge_fkey",
        "survey_submissions",
        "route_edges",
        ["published_route_edge_id"],
        ["id"],
        source_schema="public",
        referent_schema="public",
        ondelete="SET NULL",
    )

    # ---------------------------------------------------------
    # 5. Spatial and relationship indexes
    # ---------------------------------------------------------
    op.execute("""
        CREATE INDEX buildings_footprint_gix
        ON public.buildings USING GIST (footprint)
    """)

    op.execute("""
        CREATE INDEX route_edges_path_geometry_gix
        ON public.route_edges USING GIST (path_geometry)
    """)

    op.execute("""
        CREATE INDEX survey_submissions_geometry_gix
        ON public.survey_submissions USING GIST (geometry)
    """)

    op.create_index(
        "survey_submissions_target_building_idx",
        "survey_submissions",
        ["target_building_id"],
        schema="public",
    )

    op.create_index(
        "survey_submissions_target_floor_idx",
        "survey_submissions",
        ["target_floor_id"],
        schema="public",
    )


def downgrade() -> None:
    # Remove indexes first.
    op.drop_index(
        "survey_submissions_target_floor_idx",
        table_name="survey_submissions",
        schema="public",
    )

    op.drop_index(
        "survey_submissions_target_building_idx",
        table_name="survey_submissions",
        schema="public",
    )

    op.execute("""
        DROP INDEX IF EXISTS public.survey_submissions_geometry_gix
    """)

    op.execute("""
        DROP INDEX IF EXISTS public.route_edges_path_geometry_gix
    """)

    op.execute("""
        DROP INDEX IF EXISTS public.buildings_footprint_gix
    """)

    # Remove survey submission relationships.
    for constraint in [
        "survey_submissions_published_route_edge_fkey",
        "survey_submissions_published_building_fkey",
        "survey_submissions_published_place_fkey",
        "survey_submissions_target_floor_fkey",
        "survey_submissions_target_building_fkey",
    ]:
        op.drop_constraint(
            constraint,
            "survey_submissions",
            schema="public",
            type_="foreignkey",
        )

    op.drop_constraint(
        "survey_submissions_geometry_valid_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.drop_constraint(
        "survey_submissions_feature_type_check",
        "survey_submissions",
        schema="public",
        type_="check",
    )

    op.drop_column(
        "survey_submissions",
        "published_at",
        schema="public",
    )

    op.drop_column(
        "survey_submissions",
        "published_route_edge_id",
        schema="public",
    )

    op.drop_column(
        "survey_submissions",
        "published_building_id",
        schema="public",
    )

    op.drop_column(
        "survey_submissions",
        "target_floor_id",
        schema="public",
    )

    op.drop_column(
        "survey_submissions",
        "target_building_id",
        schema="public",
    )

    op.execute("""
        ALTER TABLE public.survey_submissions
        DROP COLUMN geometry
    """)

    op.drop_column(
        "survey_submissions",
        "feature_type",
        schema="public",
    )

    # Remove routing relationships and geometry.
    op.drop_constraint(
        "route_edges_to_node_id_fkey",
        "route_edges",
        schema="public",
        type_="foreignkey",
    )

    op.drop_constraint(
        "route_edges_from_node_id_fkey",
        "route_edges",
        schema="public",
        type_="foreignkey",
    )

    op.execute("""
        ALTER TABLE public.route_edges
        DROP CONSTRAINT route_edges_path_geometry_valid_check
    """)

    op.execute("""
        ALTER TABLE public.route_edges
        DROP COLUMN path_geometry
    """)

    # Remove building footprint.
    op.execute("""
        ALTER TABLE public.buildings
        DROP CONSTRAINT buildings_footprint_valid_check
    """)

    op.execute("""
        ALTER TABLE public.buildings
        DROP COLUMN footprint
    """)
