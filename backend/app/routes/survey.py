
import json
from typing import Annotated, Any, Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import ARRAY, Text, bindparam, text

from app.database import get_engine
from app.dependencies import (
    AuthenticatedUser,
    get_current_admin,
    get_current_surveyor,
)


router = APIRouter(prefix="/survey", tags=["survey"])


SurveyCategory = Literal[
    "building",
    "classroom",
    "laboratory",
    "library",
    "study_area",
    "toilet",
    "cafeteria",
    "office",
    "parking",
    "transport",
    "accessibility",
    "other",
]

SubmissionType = Literal["new", "correction"]

FeatureType = Literal[
    "place",
    "building",
    "room",
    "facility",
    "pathway",
    "entrance",
    "navigation_node",
]

NodeType = Literal[
    "entrance",
    "junction",
    "doorway",
    "access_point",
]

PathwayTraversalType = Literal[
    "walkway",
    "stairs",
    "ramp",
    "corridor",
    "road",
    "other",
]

ReviewStatus = Literal[
    "pending",
    "approved",
    "rejected",
    "revision_requested",
]


class SurveySubmissionCreate(BaseModel):
    submission_type: SubmissionType = "new"
    category: SurveyCategory
    name: str = Field(min_length=2, max_length=200)
    description: str | None = Field(default=None, max_length=3000)

    building_name: str | None = Field(default=None, max_length=200)
    floor_label: str | None = Field(default=None, max_length=100)
    room_number: str | None = Field(default=None, max_length=50)

    # Required for legacy point-based submissions.
    # Map submissions derive these from their geometry.
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)

    photo_urls: list[str] = Field(default_factory=list, max_length=5)

    # Optional map-specific fields preserve compatibility with old clients.
    campus_id: str | None = Field(default=None, min_length=1, max_length=100)
    feature_type: FeatureType | None = None
    geometry: dict[str, Any] | None = None

    target_building_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )
    target_floor_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )

    # Explicit reference to the official feature being corrected.
    target_feature_type: FeatureType | None = None
    target_feature_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )

    # Navigation-node details.
    node_type: NodeType | None = None

    # A pathway must connect two existing approved navigation nodes.
    pathway_start_node_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )
    pathway_end_node_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=100,
    )
    pathway_traversal_type: PathwayTraversalType | None = None
    pathway_accessible: bool | None = None
    pathway_covered: bool | None = None
    pathway_indoor: bool | None = None
    pathway_stair_free: bool | None = None


class SurveyReviewRequest(BaseModel):
    status: Literal["approved", "rejected", "revision_requested"]
    review_notes: str | None = Field(default=None, max_length=3000)


def serialize_submission(row) -> dict:
    """Serialize both legacy and map-aware survey submissions."""

    geometry_json = row.get("geometry_json") or row.get("geometry")
    return {
        "id": row["id"],
        "submitted_by": row["submitted_by"],
        "submission_type": row["submission_type"],
        "category": row["category"],
        "name": row["name"],
        "description": row["description"],
        "building_name": row["building_name"],
        "floor_label": row["floor_label"],
        "room_number": row["room_number"],
        "latitude": row["latitude"],
        "longitude": row["longitude"],
        "photo_urls": row["photo_urls"] or [],
        "status": row["status"],
        "reviewed_by": row["reviewed_by"],
        "review_notes": row["review_notes"],
        "reviewed_at": row["reviewed_at"],
        "published_place_id": row["published_place_id"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
        "campus_id": row.get("campus_id"),
        "feature_type": row.get("feature_type", "place"),
        "geometry": (
            json.loads(geometry_json)
            if isinstance(geometry_json, str)
            else None
        ),
        "target_building_id": row.get("target_building_id"),
        "target_floor_id": row.get("target_floor_id"),
        "target_feature_type": row.get("target_feature_type"),
        "target_feature_id": row.get("target_feature_id"),
        "published_building_id": row.get("published_building_id"),
        "published_route_edge_id": row.get("published_route_edge_id"),
        "published_route_node_id": row.get("published_route_node_id"),
        "node_type": row.get("node_type"),
        "pathway_start_node_id": row.get("pathway_start_node_id"),
        "pathway_end_node_id": row.get("pathway_end_node_id"),
        "pathway_traversal_type": row.get("pathway_traversal_type"),
        "pathway_accessible": row.get("pathway_accessible"),
        "pathway_covered": row.get("pathway_covered"),
        "pathway_indoor": row.get("pathway_indoor"),
        "pathway_stair_free": row.get("pathway_stair_free"),
        "published_at": row.get("published_at"),
    }


def is_map_submission(payload: SurveySubmissionCreate) -> bool:
    """Determine whether the request uses the new mapping workflow."""

    return any(
        value is not None
        for value in (
            payload.campus_id,
            payload.feature_type,
            payload.geometry,
            payload.target_building_id,
            payload.target_floor_id,
            payload.target_feature_type,
            payload.target_feature_id,
        )
    )


def validate_map_geometry(
    connection,
    payload: SurveySubmissionCreate,
) -> tuple[float, float]:
    """Validate GeoJSON with PostGIS and return representative coordinates."""

    if not payload.campus_id:
        raise HTTPException(
            status_code=422,
            detail="A campus_id is required for map submissions.",
        )

    if payload.geometry is None:
        raise HTTPException(
            status_code=422,
            detail="GeoJSON geometry is required for map submissions.",
        )

    feature_type = payload.feature_type or "place"

    if feature_type == "navigation_node" and not payload.node_type:
        raise HTTPException(
            status_code=422,
            detail="A navigation node must have a node_type.",
        )

    if feature_type != "navigation_node" and payload.node_type is not None:
        raise HTTPException(
            status_code=422,
            detail="node_type is only valid for navigation_node submissions.",
        )

    if feature_type == "pathway":
        required_pathway_fields = {
            "pathway_start_node_id": payload.pathway_start_node_id,
            "pathway_end_node_id": payload.pathway_end_node_id,
            "pathway_traversal_type": payload.pathway_traversal_type,
            "pathway_accessible": payload.pathway_accessible,
            "pathway_covered": payload.pathway_covered,
            "pathway_indoor": payload.pathway_indoor,
            "pathway_stair_free": payload.pathway_stair_free,
        }

        missing_fields = [
            field
            for field, value in required_pathway_fields.items()
            if value is None
        ]

        if missing_fields:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Pathway submissions require: "
                    + ", ".join(missing_fields)
                ),
            )

        if payload.pathway_start_node_id == payload.pathway_end_node_id:
            raise HTTPException(
                status_code=422,
                detail="A pathway must connect two different navigation nodes.",
            )

        endpoints = connection.execute(
            text("""
                SELECT id
                FROM public.route_nodes
                WHERE id IN (:start_node_id, :end_node_id)
                  AND campus_id = :campus_id
                  AND active = TRUE
            """),
            {
                "start_node_id": payload.pathway_start_node_id,
                "end_node_id": payload.pathway_end_node_id,
                "campus_id": payload.campus_id,
            },
        ).scalars().all()

        if len(set(endpoints)) != 2:
            raise HTTPException(
                status_code=422,
                detail=(
                    "Both pathway endpoints must be active navigation "
                    "nodes belonging to the selected campus."
                ),
            )

    elif any(
        value is not None
        for value in (
            payload.pathway_start_node_id,
            payload.pathway_end_node_id,
            payload.pathway_traversal_type,
            payload.pathway_accessible,
            payload.pathway_covered,
            payload.pathway_indoor,
            payload.pathway_stair_free,
        )
    ):
        raise HTTPException(
            status_code=422,
            detail="Pathway connection fields are only valid for pathway submissions.",
        )

    if feature_type == "room" and not payload.target_building_id:
        raise HTTPException(
            status_code=422,
            detail="A building must be selected for a room.",
        )

    if payload.target_floor_id and not payload.target_building_id:
        raise HTTPException(
            status_code=422,
            detail="A building must be selected when specifying a floor.",
        )

    if payload.target_floor_id and not payload.target_building_id:
        raise HTTPException(
            status_code=422,
            detail="A target floor requires a target building.",
        )

    # Ensure the campus exists and is active.
    campus = connection.execute(
        text("""
            SELECT id
            FROM public.campuses
            WHERE id = :campus_id
              AND status = 'active'
        """),
        {"campus_id": payload.campus_id},
    ).first()

    if campus is None:
        raise HTTPException(
            status_code=404,
            detail="Active campus not found.",
        )

    # Ensure a selected building belongs to the selected campus.
    if payload.target_building_id:
        building = connection.execute(
            text("""
                SELECT id
                FROM public.buildings
                WHERE id = :building_id
                  AND campus_id = :campus_id
                  AND status = 'active'
            """),
            {
                "building_id": payload.target_building_id,
                "campus_id": payload.campus_id,
            },
        ).first()

        if building is None:
            raise HTTPException(
                status_code=422,
                detail="The selected building does not belong to this active campus.",
            )

    # Ensure the selected floor belongs to the selected building.
    if payload.target_floor_id:
        floor = connection.execute(
            text("""
                SELECT id
                FROM public.floors
                WHERE id = :floor_id
                  AND building_id = :building_id
            """),
            {
                "floor_id": payload.target_floor_id,
                "building_id": payload.target_building_id,
            },
        ).first()

        if floor is None:
            raise HTTPException(
                status_code=422,
                detail="The selected floor does not belong to the selected building.",
            )

    try:
        result = connection.execute(
            text("""
                WITH parsed AS (
                    SELECT ST_SetSRID(
                        ST_GeomFromGeoJSON(:geometry),
                        4326
                    ) AS geom
                )
                SELECT
                    GeometryType(geom) AS geometry_type,
                    ST_IsValid(geom) AS is_valid,
                    ST_IsEmpty(geom) AS is_empty,
                    ST_Y(
                        CASE
                            WHEN :feature_type = 'building'
                                THEN ST_PointOnSurface(geom)
                            WHEN :feature_type = 'pathway'
                                THEN ST_LineInterpolatePoint(geom, 0.5)
                            ELSE geom
                        END
                    ) AS latitude,
                    ST_X(
                        CASE
                            WHEN :feature_type = 'building'
                                THEN ST_PointOnSurface(geom)
                            WHEN :feature_type = 'pathway'
                                THEN ST_LineInterpolatePoint(geom, 0.5)
                            ELSE geom
                        END
                    ) AS longitude
                FROM parsed
            """),
            {
                "geometry": json.dumps(payload.geometry),
                "feature_type": feature_type,
            },
        ).mappings().first()

    except Exception as exc:
        raise HTTPException(
            status_code=422,
            detail="Invalid GeoJSON geometry.",
        ) from exc

    if result is None:
        raise HTTPException(
            status_code=422,
            detail="Unable to process the supplied geometry.",
        )

    if result["is_empty"]:
        raise HTTPException(
            status_code=422,
            detail="Empty geometries are not allowed.",
        )

    if not result["is_valid"]:
        raise HTTPException(
            status_code=422,
            detail="The supplied geometry is invalid.",
        )

    geometry_type = result["geometry_type"]

    allowed_geometry_types = {
        "building": {"POLYGON", "MULTIPOLYGON"},
        "pathway": {"LINESTRING"},
        "place": {"POINT"},
        "room": {"POINT"},
        "facility": {"POINT"},
        "entrance": {"POINT"},
        "navigation_node": {"POINT"},
    }

    if geometry_type not in allowed_geometry_types[feature_type]:
        expected = ", ".join(allowed_geometry_types[feature_type])

        raise HTTPException(
            status_code=422,
            detail=(
                f"Feature type '{feature_type}' requires "
                f"geometry type: {expected}."
            ),
        )

    latitude = result["latitude"]
    longitude = result["longitude"]

    if latitude is None or longitude is None:
        raise HTTPException(
            status_code=422,
            detail="Could not calculate representative geometry coordinates.",
        )

    return float(latitude), float(longitude)


def validate_correction_target(connection, payload: SurveySubmissionCreate) -> None:
    """Ensure a map correction points to a real active feature on its campus."""

    if payload.submission_type != "correction":
        if payload.target_feature_type or payload.target_feature_id:
            raise HTTPException(
                status_code=422,
                detail="New submissions cannot specify a correction target.",
            )
        return

    if not payload.target_feature_type or not payload.target_feature_id:
        raise HTTPException(
            status_code=422,
            detail=(
                "Map corrections must identify the existing feature "
                "being corrected."
            ),
        )

    if payload.target_feature_type != (payload.feature_type or "place"):
        raise HTTPException(
            status_code=422,
            detail="The correction feature type must match the selected target.",
        )

    table_by_type = {
        "building": "buildings",
        "pathway": "route_edges",
        "place": "places",
        "room": "places",
        "facility": "places",
        "entrance": "places",
        "navigation_node": "route_nodes",
    }
    table = table_by_type[payload.target_feature_type]

    result = connection.execute(
        text(f"""
            SELECT id
            FROM public.{table}
            WHERE id = :target_id
              AND campus_id = :campus_id
              AND active = TRUE
        """) if table == "route_edges" else text(f"""
            SELECT id
            FROM public.{table}
            WHERE id = :target_id
              AND campus_id = :campus_id
              AND status = 'active'
        """),
        {
            "target_id": payload.target_feature_id,
            "campus_id": payload.campus_id,
        },
    ).first()

    if result is None:
        raise HTTPException(
            status_code=422,
            detail=(
                "The selected correction target does not exist as an active "
                "feature on the selected campus."
            ),
        )


@router.post(
    "/submissions",
    status_code=status.HTTP_201_CREATED,
)
def create_submission(
    payload: SurveySubmissionCreate,
    user: Annotated[AuthenticatedUser, Depends(get_current_surveyor)],
):
    submission_id = str(uuid4())
    engine = get_engine()

    try:
        with engine.begin() as connection:

            if is_map_submission(payload):
                latitude, longitude = validate_map_geometry(
                    connection,
                    payload,
                )

                feature_type = payload.feature_type or "place"

                validate_correction_target(connection, payload)

                insert_statement = text("""
                    INSERT INTO public.survey_submissions (
                        id,
                        submitted_by,
                        submission_type,
                        category,
                        name,
                        description,
                        building_name,
                        floor_label,
                        room_number,
                        latitude,
                        longitude,
                        photo_urls,
                        status,
                        campus_id,
                        feature_type,
                        geometry,
                        target_building_id,
                        target_floor_id,
                        target_feature_type,
                        target_feature_id,
                        node_type,
                        pathway_start_node_id,
                        pathway_end_node_id,
                        pathway_traversal_type,
                        pathway_accessible,
                        pathway_covered,
                        pathway_indoor,
                        pathway_stair_free
                    )
                    VALUES (
                        :id,
                        :submitted_by,
                        :submission_type,
                        :category,
                        :name,
                        :description,
                        :building_name,
                        :floor_label,
                        :room_number,
                        :latitude,
                        :longitude,
                        :photo_urls,
                        'pending',
                        :campus_id,
                        :feature_type,
                        ST_SetSRID(
                            ST_GeomFromGeoJSON(:geometry),
                            4326
                        ),
                        :target_building_id,
                        :target_floor_id,
                        :target_feature_type,
                        :target_feature_id,
                        :node_type,
                        :pathway_start_node_id,
                        :pathway_end_node_id,
                        :pathway_traversal_type,
                        :pathway_accessible,
                        :pathway_covered,
                        :pathway_indoor,
                        :pathway_stair_free
                    )
                """).bindparams(
                    bindparam("photo_urls", type_=ARRAY(Text))
                )

                parameters = {
                    "id": submission_id,
                    "submitted_by": user.id,
                    "submission_type": payload.submission_type,
                    "category": payload.category,
                    "name": payload.name.strip(),
                    "description": payload.description,
                    "building_name": payload.building_name,
                    "floor_label": payload.floor_label,
                    "room_number": payload.room_number,
                    "latitude": latitude,
                    "longitude": longitude,
                    "photo_urls": payload.photo_urls,
                    "campus_id": payload.campus_id,
                    "feature_type": feature_type,
                    "geometry": json.dumps(payload.geometry),
                    "target_building_id": payload.target_building_id,
                    "target_floor_id": payload.target_floor_id,
                    "target_feature_type": payload.target_feature_type,
                    "target_feature_id": payload.target_feature_id,
                    "node_type": payload.node_type,
                    "pathway_start_node_id": payload.pathway_start_node_id,
                    "pathway_end_node_id": payload.pathway_end_node_id,
                    "pathway_traversal_type": payload.pathway_traversal_type,
                    "pathway_accessible": payload.pathway_accessible,
                    "pathway_covered": payload.pathway_covered,
                    "pathway_indoor": payload.pathway_indoor,
                    "pathway_stair_free": payload.pathway_stair_free,
                }

            else:
                if payload.latitude is None or payload.longitude is None:
                    raise HTTPException(
                        status_code=422,
                        detail=(
                            "Latitude and longitude are required "
                            "for legacy point-based submissions."
                        ),
                    )

                insert_statement = text("""
                    INSERT INTO public.survey_submissions (
                        id,
                        submitted_by,
                        submission_type,
                        category,
                        name,
                        description,
                        building_name,
                        floor_label,
                        room_number,
                        latitude,
                        longitude,
                        photo_urls,
                        status
                    )
                    VALUES (
                        :id,
                        :submitted_by,
                        :submission_type,
                        :category,
                        :name,
                        :description,
                        :building_name,
                        :floor_label,
                        :room_number,
                        :latitude,
                        :longitude,
                        :photo_urls,
                        'pending'
                    )
                """).bindparams(
                    bindparam("photo_urls", type_=ARRAY(Text))
                )

                parameters = {
                    "id": submission_id,
                    "submitted_by": user.id,
                    "submission_type": payload.submission_type,
                    "category": payload.category,
                    "name": payload.name.strip(),
                    "description": payload.description,
                    "building_name": payload.building_name,
                    "floor_label": payload.floor_label,
                    "room_number": payload.room_number,
                    "latitude": payload.latitude,
                    "longitude": payload.longitude,
                    "photo_urls": payload.photo_urls,
                }

            connection.execute(insert_statement, parameters)

    finally:
        engine.dispose()

    return {
        "message": "Survey submission received for review.",
        "id": submission_id,
        "status": "pending",
    }


@router.get("/submissions")
def list_my_submissions(
    user: Annotated[AuthenticatedUser, Depends(get_current_surveyor)],
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            rows = connection.execute(
                text("""
                    SELECT *
                    FROM public.survey_submissions
                    WHERE submitted_by = :user_id
                    ORDER BY created_at DESC
                """),
                {"user_id": user.id},
            ).mappings().all()

            return {
                "items": [serialize_submission(row) for row in rows],
                "total": len(rows),
            }

    finally:
        engine.dispose()


@router.get("/admin/submissions")
def list_all_submissions(
    user: Annotated[AuthenticatedUser, Depends(get_current_admin)],
    submission_status: ReviewStatus | None = Query(
        default=None,
        alias="status",
    ),
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            # PostGIS provides GeoJSON for map submissions.
            # SQLite is used by tests and has no geometry column.
            if connection.dialect.name == "postgresql":
                geometry_column = "ST_AsGeoJSON(geometry) AS geometry_json"
            else:
                geometry_column = "NULL AS geometry_json"

            if submission_status:
                rows = connection.execute(
                    text(f"""
                        SELECT
                            *,
                            {geometry_column}
                        FROM public.survey_submissions
                        WHERE status = :submission_status
                        ORDER BY created_at DESC
                    """),
                    {"submission_status": submission_status},
                ).mappings().all()

            else:
                rows = connection.execute(
                    text(f"""
                        SELECT
                            *,
                            {geometry_column}
                        FROM public.survey_submissions
                        ORDER BY created_at DESC
                    """)
                ).mappings().all()

            return {
                "items": [serialize_submission(row) for row in rows],
                "total": len(rows),
            }

    finally:
        engine.dispose()


def publish_map_submission(connection, submission):
    """Publish an approved map submission inside the caller's transaction."""

    if submission["campus_id"] is None or submission["geometry_json"] is None:
        raise HTTPException(
            status_code=422,
            detail="Map submissions require a campus and validated geometry.",
        )

    feature_type = submission["feature_type"]
    geometry = json.loads(submission["geometry_json"])
    campus_id = submission["campus_id"]

    if submission["submission_type"] == "correction":
        target_type = submission.get("target_feature_type")
        target_id = submission.get("target_feature_id")

        if not target_type or not target_id or target_type != feature_type:
            raise HTTPException(
                status_code=422,
                detail="The correction must identify an existing feature of the same type.",
            )
    else:
        target_type = None
        target_id = None

    # Navigation node publication.
    if feature_type == "navigation_node":
        node_type = submission.get("node_type")

        if node_type not in {"entrance", "junction", "doorway", "access_point"}:
            raise HTTPException(
                status_code=422,
                detail="A valid navigation node type is required.",
            )

        if target_type == "navigation_node":
            result = connection.execute(
                text("""
                    UPDATE public.route_nodes
                    SET node_type = :node_type,
                        building_id = :building_id,
                        floor_id = :floor_id,
                        location = ST_SetSRID(
                            ST_GeomFromGeoJSON(:geometry),
                            4326
                        ),
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = :target_id
                      AND campus_id = :campus_id
                      AND active = TRUE
                    RETURNING id
                """),
                {
                    "node_type": node_type,
                    "building_id": submission.get("target_building_id"),
                    "floor_id": submission.get("target_floor_id"),
                    "geometry": json.dumps(geometry),
                    "target_id": target_id,
                    "campus_id": campus_id,
                },
            ).first()

            if result is None:
                raise HTTPException(
                    status_code=422,
                    detail="The navigation node correction target is no longer active.",
                )

            node_id = result[0]

        elif target_type is None:
            node_id = str(uuid4())

            connection.execute(
                text("""
                    INSERT INTO public.route_nodes (
                        id,
                        campus_id,
                        building_id,
                        floor_id,
                        place_id,
                        node_type,
                        location,
                        active,
                        created_at,
                        updated_at
                    )
                    VALUES (
                        :id,
                        :campus_id,
                        :building_id,
                        :floor_id,
                        NULL,
                        :node_type,
                        ST_SetSRID(
                            ST_GeomFromGeoJSON(:geometry),
                            4326
                        ),
                        TRUE,
                        CURRENT_TIMESTAMP,
                        CURRENT_TIMESTAMP
                    )
                """),
                {
                    "id": node_id,
                    "campus_id": campus_id,
                    "building_id": submission.get("target_building_id"),
                    "floor_id": submission.get("target_floor_id"),
                    "node_type": node_type,
                    "geometry": json.dumps(geometry),
                },
            )

        else:
            raise HTTPException(
                status_code=422,
                detail="A navigation node can only correct another navigation node.",
            )

        return {
            "published_building_id": None,
            "published_place_id": None,
            "published_route_edge_id": None,
            "published_route_node_id": node_id,
        }

    # Pathway publication.
    if feature_type == "pathway":
        start_node_id = submission.get("pathway_start_node_id")
        end_node_id = submission.get("pathway_end_node_id")
        traversal_type = submission.get("pathway_traversal_type")

        if (
            not start_node_id
            or not end_node_id
            or start_node_id == end_node_id
            or traversal_type not in {
                "walkway", "stairs", "ramp", "corridor", "road", "other"
            }
        ):
            raise HTTPException(
                status_code=422,
                detail="The pathway requires two different nodes and a valid traversal type.",
            )

        for field in (
            "pathway_accessible",
            "pathway_covered",
            "pathway_indoor",
            "pathway_stair_free",
        ):
            if submission.get(field) is None:
                raise HTTPException(
                    status_code=422,
                    detail=f"Pathway property '{field}' is required.",
                )

        # Recheck node membership and geometry at publication time.
        # This prevents publishing a pathway against a node that was
        # deactivated or moved after the survey was submitted.
        measurements = connection.execute(
            text("""
                WITH line AS (
                    SELECT ST_SetSRID(
                        ST_GeomFromGeoJSON(:geometry),
                        4326
                    ) AS geom
                )
                SELECT
                    ST_Distance(
                        ST_StartPoint(line.geom)::geography,
                        start_node.location::geography
                    ) AS start_distance,
                    ST_Distance(
                        ST_EndPoint(line.geom)::geography,
                        end_node.location::geography
                    ) AS end_distance,
                    ST_Length(line.geom::geography) AS distance_meters
                FROM line
                JOIN public.route_nodes AS start_node
                  ON start_node.id = :start_node_id
                 AND start_node.campus_id = :campus_id
                 AND start_node.active = TRUE
                JOIN public.route_nodes AS end_node
                  ON end_node.id = :end_node_id
                 AND end_node.campus_id = :campus_id
                 AND end_node.active = TRUE
                WHERE start_node.location IS NOT NULL
                  AND end_node.location IS NOT NULL
            """),
            {
                "geometry": json.dumps(geometry),
                "start_node_id": start_node_id,
                "end_node_id": end_node_id,
                "campus_id": campus_id,
            },
        ).mappings().first()

        if measurements is None:
            raise HTTPException(
                status_code=422,
                detail="Both pathway endpoints must be active, located nodes on this campus.",
            )

        if (
            measurements["start_distance"] > 5
            or measurements["end_distance"] > 5
        ):
            raise HTTPException(
                status_code=422,
                detail="The pathway geometry must begin and end within 5 metres of its selected nodes.",
            )

        distance_meters = float(measurements["distance_meters"])

        if distance_meters <= 0:
            raise HTTPException(
                status_code=422,
                detail="A pathway must have a positive length.",
            )

        pathway_values = {
            "campus_id": campus_id,
            "start_node_id": start_node_id,
            "end_node_id": end_node_id,
            "distance_meters": distance_meters,
            "traversal_type": traversal_type,
            "accessible": submission["pathway_accessible"],
            "covered": submission["pathway_covered"],
            "indoor": submission["pathway_indoor"],
            "stair_free": submission["pathway_stair_free"],
            "geometry": json.dumps(geometry),
        }

        if target_type == "pathway":
            result = connection.execute(
                text("""
                    UPDATE public.route_edges
                    SET from_node_id = :start_node_id,
                        to_node_id = :end_node_id,
                        distance_meters = :distance_meters,
                        traversal_type = :traversal_type,
                        accessible = :accessible,
                        covered = :covered,
                        indoor = :indoor,
                        stair_free = :stair_free,
                        path_geometry = ST_SetSRID(
                            ST_GeomFromGeoJSON(:geometry),
                            4326
                        ),
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = :target_id
                      AND campus_id = :campus_id
                      AND active = TRUE
                    RETURNING id
                """),
                {
                    **pathway_values,
                    "target_id": target_id,
                },
            ).first()

            if result is None:
                raise HTTPException(
                    status_code=422,
                    detail="The pathway correction target is no longer active.",
                )

            edge_id = result[0]

        elif target_type is None:
            edge_id = str(uuid4())

            connection.execute(
                text("""
                    INSERT INTO public.route_edges (
                        id,
                        campus_id,
                        from_node_id,
                        to_node_id,
                        distance_meters,
                        traversal_type,
                        accessible,
                        covered,
                        indoor,
                        stair_free,
                        active,
                        path_geometry,
                        created_at,
                        updated_at
                    )
                    VALUES (
                        :id,
                        :campus_id,
                        :start_node_id,
                        :end_node_id,
                        :distance_meters,
                        :traversal_type,
                        :accessible,
                        :covered,
                        :indoor,
                        :stair_free,
                        TRUE,
                        ST_SetSRID(
                            ST_GeomFromGeoJSON(:geometry),
                            4326
                        ),
                        CURRENT_TIMESTAMP,
                        CURRENT_TIMESTAMP
                    )
                """),
                {
                    **pathway_values,
                    "id": edge_id,
                },
            )

        else:
            raise HTTPException(
                status_code=422,
                detail="A pathway can only correct another pathway.",
            )

        return {
            "published_building_id": None,
            "published_place_id": None,
            "published_route_edge_id": edge_id,
            "published_route_node_id": None,
        }

    # Existing building publication.
    if feature_type == "building":
        if target_type == "building":
            result = connection.execute(
                text("""
                    UPDATE public.buildings
                    SET name = :name,
                        description = :description,
                        footprint = ST_Multi(
                            ST_SetSRID(
                                ST_GeomFromGeoJSON(:geometry),
                                4326
                            )
                        ),
                        location = ST_PointOnSurface(
                            ST_Multi(
                                ST_SetSRID(
                                    ST_GeomFromGeoJSON(:geometry),
                                    4326
                                )
                            )
                        ),
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = :target_id
                      AND campus_id = :campus_id
                      AND status = 'active'
                    RETURNING id
                """),
                {
                    "name": submission["name"],
                    "description": submission["description"],
                    "geometry": json.dumps(geometry),
                    "target_id": target_id,
                    "campus_id": campus_id,
                },
            ).first()

            if result is None:
                raise HTTPException(
                    status_code=422,
                    detail="The building correction target is no longer active.",
                )

            building_id = result[0]

        elif target_type is None:
            building_id = str(uuid4())

            connection.execute(
                text("""
                    INSERT INTO public.buildings (
                        id, campus_id, name, description, status,
                        footprint, location, created_at, updated_at
                    )
                    VALUES (
                        :id, :campus_id, :name, :description, 'active',
                        ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(:geometry), 4326)),
                        ST_PointOnSurface(
                            ST_Multi(ST_SetSRID(ST_GeomFromGeoJSON(:geometry), 4326))
                        ),
                        CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                    )
                """),
                {
                    "id": building_id,
                    "campus_id": campus_id,
                    "name": submission["name"],
                    "description": submission["description"],
                    "geometry": json.dumps(geometry),
                },
            )

        else:
            raise HTTPException(
                status_code=422,
                detail="A building can only correct an existing building.",
            )

        return {
            "published_building_id": building_id,
            "published_place_id": None,
            "published_route_edge_id": None,
            "published_route_node_id": None,
        }

    # Existing place, room, facility and entrance publication.
    place_types = {"place", "room", "facility", "entrance"}

    if feature_type not in place_types:
        raise HTTPException(
            status_code=422,
            detail="Unsupported map feature type for publication.",
        )

    if target_type is not None:
        if target_type not in place_types:
            raise HTTPException(
                status_code=422,
                detail="This correction target is not a place feature.",
            )

        result = connection.execute(
            text("""
                UPDATE public.places
                SET name = :name,
                    description = :description,
                    category = :category,
                    building_id = COALESCE(:building_id, building_id),
                    floor_id = COALESCE(:floor_id, floor_id),
                    location = ST_SetSRID(
                        ST_GeomFromGeoJSON(:geometry),
                        4326
                    ),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = :target_id
                  AND campus_id = :campus_id
                  AND status = 'active'
                RETURNING id
            """),
            {
                "name": submission["name"],
                "description": submission["description"],
                "category": submission["category"],
                "building_id": submission.get("target_building_id"),
                "floor_id": submission.get("target_floor_id"),
                "geometry": json.dumps(geometry),
                "target_id": target_id,
                "campus_id": campus_id,
            },
        ).first()

        if result is None:
            raise HTTPException(
                status_code=422,
                detail="The place correction target is no longer active.",
            )

        place_id = result[0]

    else:
        place_id = str(uuid4())

        connection.execute(
            text("""
                INSERT INTO public.places (
                    id, campus_id, building_id, floor_id, name,
                    description, category, status, location,
                    created_at, updated_at
                )
                VALUES (
                    :id, :campus_id, :building_id, :floor_id, :name,
                    :description, :category, 'active',
                    ST_SetSRID(ST_GeomFromGeoJSON(:geometry), 4326),
                    CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
                )
            """),
            {
                "id": place_id,
                "campus_id": campus_id,
                "building_id": submission.get("target_building_id"),
                "floor_id": submission.get("target_floor_id"),
                "name": submission["name"],
                "description": submission["description"],
                "category": submission["category"],
                "geometry": json.dumps(geometry),
            },
        )

    return {
        "published_building_id": None,
        "published_place_id": place_id,
        "published_route_edge_id": None,
        "published_route_node_id": None,
    }


@router.patch("/admin/submissions/{submission_id}/review")
def review_submission(
    submission_id: str,
    payload: SurveyReviewRequest,
    user: Annotated[AuthenticatedUser, Depends(get_current_admin)],
):
    engine = get_engine()

    try:
        with engine.begin() as connection:
            if connection.dialect.name == "postgresql":
                submission = connection.execute(
                    text("""
                        SELECT
                            *,
                            ST_AsGeoJSON(geometry) AS geometry_json
                        FROM public.survey_submissions
                        WHERE id = :submission_id
                        FOR UPDATE
                    """),
                    {"submission_id": submission_id},
                ).mappings().first()
            else:
                submission = connection.execute(
                    text("""
                        SELECT *
                        FROM public.survey_submissions
                        WHERE id = :submission_id
                    """),
                    {"submission_id": submission_id},
                ).mappings().first()

            if submission is not None:
                submission = dict(submission)
                submission.setdefault("campus_id", None)
                submission.setdefault("geometry", None)
                submission.setdefault(
                    "geometry_json",
                    submission.get("geometry"),
                )
                submission.setdefault("published_at", None)
                submission.setdefault("published_place_id", None)
                submission.setdefault("published_building_id", None)
                submission.setdefault("published_route_edge_id", None)
                submission.setdefault("published_route_node_id", None)

            if submission is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Survey submission not found.",
                )

            is_map = (
                submission["campus_id"] is not None
                or submission["geometry"] is not None
            )

            publication = {
                "published_building_id": submission["published_building_id"],
                "published_place_id": submission["published_place_id"],
                "published_route_edge_id": submission["published_route_edge_id"],
                "published_route_node_id": submission["published_route_node_id"],
            }

            if payload.status == "approved" and is_map:
                if submission["published_at"] is None:
                    publication = publish_map_submission(
                        connection,
                        submission,
                    )

                    connection.execute(
                        text("""
                            UPDATE public.survey_submissions
                            SET status = 'approved',
                                review_notes = :review_notes,
                                reviewed_by = :reviewed_by,
                                reviewed_at = CURRENT_TIMESTAMP,
                                published_place_id = :published_place_id,
                                published_building_id = :published_building_id,
                                published_route_edge_id = :published_route_edge_id,
                                published_route_node_id = :published_route_node_id,
                                published_at = CURRENT_TIMESTAMP,
                                updated_at = CURRENT_TIMESTAMP
                            WHERE id = :submission_id
                        """),
                        {
                            **publication,
                            "review_notes": payload.review_notes,
                            "reviewed_by": user.id,
                            "submission_id": submission_id,
                        },
                    )

                else:
                    connection.execute(
                        text("""
                            UPDATE public.survey_submissions
                            SET status = 'approved',
                                review_notes = :review_notes,
                                reviewed_by = :reviewed_by,
                                reviewed_at = CURRENT_TIMESTAMP,
                                updated_at = CURRENT_TIMESTAMP
                            WHERE id = :submission_id
                        """),
                        {
                            "review_notes": payload.review_notes,
                            "reviewed_by": user.id,
                            "submission_id": submission_id,
                        },
                    )

            else:
                connection.execute(
                    text("""
                        UPDATE public.survey_submissions
                        SET status = :new_status,
                            review_notes = :review_notes,
                            reviewed_by = :reviewed_by,
                            reviewed_at = CURRENT_TIMESTAMP,
                            updated_at = CURRENT_TIMESTAMP
                        WHERE id = :submission_id
                    """),
                    {
                        "new_status": payload.status,
                        "review_notes": payload.review_notes,
                        "reviewed_by": user.id,
                        "submission_id": submission_id,
                    },
                )

            return {
                "message": (
                    "Survey submission approved and published."
                    if payload.status == "approved" and is_map
                    else "Survey submission reviewed successfully."
                ),
                "id": submission_id,
                "status": payload.status,
                **publication,
            }

    finally:
        engine.dispose()
