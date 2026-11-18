
from collections import defaultdict
import heapq
import re
from typing import Annotated
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import text

from app.database import get_engine
from app.dependencies import (
    AuthenticatedUser,
    get_current_admin,
    get_current_user,
)


router = APIRouter(prefix="/campuses", tags=["campuses"])


class CampusCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    slug: str | None = Field(default=None, min_length=2, max_length=100)
    description: str | None = Field(default=None, max_length=3000)
    address: str | None = Field(default=None, max_length=500)
    timezone: str = Field(default="Asia/Kolkata", max_length=100)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)


def generate_slug(name: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug[:100].strip("-")


def serialize_campus(row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "slug": row["slug"],
        "description": row["description"],
        "address": row["address"],
        "timezone": row["timezone"],
        "status": row["status"],
        "latitude": row["latitude"],
        "longitude": row["longitude"],
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


@router.post("", status_code=status.HTTP_201_CREATED)
def create_campus(
    payload: CampusCreate,
    user: Annotated[AuthenticatedUser, Depends(get_current_admin)],
):
    name = payload.name.strip()

    if not name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Campus name cannot be blank.",
        )

    if (payload.latitude is None) != (payload.longitude is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Latitude and longitude must be provided together.",
        )

    slug = (
        payload.slug.strip().lower()
        if payload.slug
        else generate_slug(name)
    )

    if not slug or not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Campus slug must contain lowercase letters, numbers and hyphens.",
        )

    campus_id = str(uuid4())
    engine = get_engine()

    try:
        with engine.begin() as connection:
            existing = connection.execute(
                text("""
                    SELECT id
                    FROM public.campuses
                    WHERE slug = :slug
                    LIMIT 1
                """),
                {"slug": slug},
            ).first()

            if existing:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A campus with this slug already exists.",
                )

            if payload.latitude is None:
                connection.execute(
                    text("""
                        INSERT INTO public.campuses (
                            id,
                            name,
                            slug,
                            description,
                            address,
                            timezone,
                            status,
                            updated_at
                        )
                        VALUES (
                            :id,
                            :name,
                            :slug,
                            :description,
                            :address,
                            :timezone,
                            'active',
                            CURRENT_TIMESTAMP
                        )
                    """),
                    {
                        "id": campus_id,
                        "name": name,
                        "slug": slug,
                        "description": payload.description,
                        "address": payload.address,
                        "timezone": payload.timezone,
                    },
                )
            else:
                connection.execute(
                    text("""
                        INSERT INTO public.campuses (
                            id,
                            name,
                            slug,
                            description,
                            address,
                            timezone,
                            status,
                            location,
                            updated_at
                        )
                        VALUES (
                            :id,
                            :name,
                            :slug,
                            :description,
                            :address,
                            :timezone,
                            'active',
                            ST_SetSRID(
                                ST_MakePoint(:longitude, :latitude),
                                4326
                            ),
                            CURRENT_TIMESTAMP
                        )
                    """),
                    {
                        "id": campus_id,
                        "name": name,
                        "slug": slug,
                        "description": payload.description,
                        "address": payload.address,
                        "timezone": payload.timezone,
                        "latitude": payload.latitude,
                        "longitude": payload.longitude,
                    },
                )

            row = connection.execute(
                text("""
                    SELECT
                        id,
                        name,
                        slug,
                        description,
                        address,
                        timezone,
                        status,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        created_at,
                        updated_at
                    FROM public.campuses
                    WHERE id = :campus_id
                """),
                {"campus_id": campus_id},
            ).mappings().one()

            return {
                "message": "Campus created successfully.",
                "campus": serialize_campus(row),
            }

    finally:
        engine.dispose()


@router.get("")
def list_campuses(
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            rows = connection.execute(
                text("""
                    SELECT
                        id,
                        name,
                        slug,
                        description,
                        address,
                        timezone,
                        status,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        created_at,
                        updated_at
                    FROM public.campuses
                    WHERE status = 'active'
                    ORDER BY name
                """)
            ).mappings().all()

            return {
                "items": [serialize_campus(row) for row in rows],
                "total": len(rows),
            }

    finally:
        engine.dispose()


@router.get("/{campus_id}")
def get_campus(
    campus_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            row = connection.execute(
                text("""
                    SELECT
                        id,
                        name,
                        slug,
                        description,
                        address,
                        timezone,
                        status,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        created_at,
                        updated_at
                    FROM public.campuses
                    WHERE id = :campus_id
                      AND status = 'active'
                    LIMIT 1
                """),
                {"campus_id": campus_id},
            ).mappings().first()

            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Campus not found.",
                )

            return {"campus": serialize_campus(row)}

    finally:
        engine.dispose()


@router.get("/{campus_id}/map")
def get_campus_map(
    campus_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            campus = connection.execute(
                text("""
                    SELECT
                        id,
                        name,
                        slug,
                        description,
                        address,
                        timezone,
                        status,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        created_at,
                        updated_at
                    FROM public.campuses
                    WHERE id = :campus_id
                      AND status = 'active'
                    LIMIT 1
                """),
                {"campus_id": campus_id},
            ).mappings().first()

            if campus is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Campus not found.",
                )

            buildings = connection.execute(
                text("""
                    SELECT
                        id,
                        campus_id,
                        name,
                        code,
                        description,
                        status,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        ST_AsGeoJSON(footprint)::json AS footprint
                    FROM public.buildings
                    WHERE campus_id = :campus_id
                      AND status = 'active'
                    ORDER BY name
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            floors = connection.execute(
                text("""
                    SELECT
                        f.id,
                        f.building_id,
                        f.label,
                        f.level_number,
                        f.sort_order
                    FROM public.floors f
                    JOIN public.buildings b
                      ON b.id = f.building_id
                    WHERE b.campus_id = :campus_id
                      AND b.status = 'active'
                    ORDER BY b.name, f.sort_order, f.label
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            places = connection.execute(
                text("""
                    SELECT
                        id,
                        campus_id,
                        building_id,
                        floor_id,
                        name,
                        slug,
                        description,
                        category,
                        aliases,
                        accessibility,
                        status,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        indoor_x,
                        indoor_y
                    FROM public.places
                    WHERE campus_id = :campus_id
                      AND status = 'active'
                    ORDER BY name
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            route_nodes = connection.execute(
                text("""
                    SELECT
                        id,
                        campus_id,
                        building_id,
                        floor_id,
                        place_id,
                        node_type,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        ST_AsGeoJSON(location)::json AS geometry,
                        indoor_x,
                        indoor_y
                    FROM public.route_nodes
                    WHERE campus_id = :campus_id
                      AND active = TRUE
                    ORDER BY id
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            pathways = connection.execute(
                text("""
                    SELECT
                        e.id,
                        e.from_node_id,
                        e.to_node_id,
                        e.distance_meters,
                        e.traversal_type,
                        e.accessible,
                        e.covered,
                        e.indoor,
                        e.stair_free,
                        ST_AsGeoJSON(e.path_geometry)::json AS geometry
                    FROM public.route_edges e
                    WHERE e.campus_id = :campus_id
                      AND e.active = TRUE
                    ORDER BY e.id
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            return {
                "campus": serialize_campus(campus),
                "buildings": [dict(row) for row in buildings],
                "floors": [dict(row) for row in floors],
                "places": [dict(row) for row in places],
                "route_nodes": [dict(row) for row in route_nodes],
                "pathways": [dict(row) for row in pathways],
            }

    finally:
        engine.dispose()


def _serialize_route_node(row) -> dict:
    return {
        "id": row["id"],
        "campus_id": row["campus_id"],
        "building_id": row.get("building_id"),
        "floor_id": row.get("floor_id"),
        "place_id": row.get("place_id"),
        "node_type": row.get("node_type"),
        "latitude": row.get("latitude"),
        "longitude": row.get("longitude"),
        "geometry": row.get("geometry"),
        "indoor_x": row.get("indoor_x"),
        "indoor_y": row.get("indoor_y"),
        "active": row.get("active"),
    }


def _serialize_pathway(row) -> dict:
    return {
        "id": row["id"],
        "campus_id": row["campus_id"],
        "from_node_id": row["from_node_id"],
        "to_node_id": row["to_node_id"],
        "distance_meters": row.get("distance_meters"),
        "traversal_type": row.get("traversal_type"),
        "accessible": row.get("accessible"),
        "covered": row.get("covered"),
        "indoor": row.get("indoor"),
        "stair_free": row.get("stair_free"),
        "geometry": row.get("geometry"),
        "active": row.get("active"),
    }


@router.get("/{campus_id}/nodes")
@router.get("/{campus_id}/navigation-nodes")
def get_campus_nodes(
    campus_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            row = connection.execute(
                text("""
                    SELECT id
                    FROM public.campuses
                    WHERE id = :campus_id AND status = 'active'
                    LIMIT 1
                """),
                {"campus_id": campus_id},
            ).first()

            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Campus not found.",
                )

            nodes = connection.execute(
                text("""
                    SELECT
                        id,
                        campus_id,
                        building_id,
                        floor_id,
                        place_id,
                        node_type,
                        active,
                        ST_Y(location) AS latitude,
                        ST_X(location) AS longitude,
                        ST_AsGeoJSON(location)::json AS geometry,
                        indoor_x,
                        indoor_y
                    FROM public.route_nodes
                    WHERE campus_id = :campus_id
                      AND active = TRUE
                    ORDER BY id
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            return {"items": [_serialize_route_node(row) for row in nodes], "total": len(nodes)}
    finally:
        engine.dispose()


@router.get("/{campus_id}/pathways")
@router.get("/{campus_id}/navigation-pathways")
def get_campus_pathways(
    campus_id: str,
    user: Annotated[AuthenticatedUser, Depends(get_current_user)],
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            row = connection.execute(
                text("""
                    SELECT id
                    FROM public.campuses
                    WHERE id = :campus_id AND status = 'active'
                    LIMIT 1
                """),
                {"campus_id": campus_id},
            ).first()

            if row is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Campus not found.",
                )

            pathways = connection.execute(
                text("""
                    SELECT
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
                        ST_AsGeoJSON(path_geometry)::json AS geometry
                    FROM public.route_edges
                    WHERE campus_id = :campus_id
                      AND active = TRUE
                    ORDER BY id
                """),
                {"campus_id": campus_id},
            ).mappings().all()

            return {"items": [_serialize_pathway(row) for row in pathways], "total": len(pathways)}
    finally:
        engine.dispose()


@router.get("/{campus_id}/route")
@router.get("/{campus_id}/routes")
def get_route_between_nodes(
    campus_id: str,
    start_node_id: str | None = Query(default=None),
    end_node_id: str | None = Query(default=None),
    accessible: bool | None = Query(default=None),
    stair_free: bool | None = Query(default=None),
    user: Annotated[AuthenticatedUser, Depends(get_current_user)] = None,
):
    if not start_node_id or not end_node_id:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Both start_node_id and end_node_id are required.",
        )

    return _calculate_route(
        campus_id=campus_id,
        start_node_id=start_node_id,
        end_node_id=end_node_id,
        accessible=accessible,
        stair_free=stair_free,
        user=user,
    )


@router.get("/{campus_id}/route/{start_node_id}/{end_node_id}")
def get_route_between_nodes_by_path(
    campus_id: str,
    start_node_id: str,
    end_node_id: str,
    accessible: bool | None = Query(default=None),
    stair_free: bool | None = Query(default=None),
    user: Annotated[AuthenticatedUser, Depends(get_current_user)] = None,
):
    return _calculate_route(
        campus_id=campus_id,
        start_node_id=start_node_id,
        end_node_id=end_node_id,
        accessible=accessible,
        stair_free=stair_free,
        user=user,
    )


def _calculate_route(
    campus_id: str,
    start_node_id: str,
    end_node_id: str,
    accessible: bool | None,
    stair_free: bool | None,
    user: AuthenticatedUser | None,
):
    engine = get_engine()

    try:
        with engine.connect() as connection:
            campus = connection.execute(
                text("""
                    SELECT id
                    FROM public.campuses
                    WHERE id = :campus_id AND status = 'active'
                    LIMIT 1
                """),
                {"campus_id": campus_id},
            ).first()

            if campus is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Campus not found.",
                )

            start_node = connection.execute(
                text("""
                    SELECT id, campus_id, active
                    FROM public.route_nodes
                    WHERE id = :start_node_id
                      AND campus_id = :campus_id
                      AND active = TRUE
                    LIMIT 1
                """),
                {"campus_id": campus_id, "start_node_id": start_node_id},
            ).mappings().first()
            end_node = connection.execute(
                text("""
                    SELECT id, campus_id, active
                    FROM public.route_nodes
                    WHERE id = :end_node_id
                      AND campus_id = :campus_id
                      AND active = TRUE
                    LIMIT 1
                """),
                {"campus_id": campus_id, "end_node_id": end_node_id},
            ).mappings().first()

            if start_node is None or end_node is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="Both start and end nodes must be active campus navigation nodes.",
                )

            rows = connection.execute(
                text("""
                    SELECT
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
                        active
                    FROM public.route_edges
                    WHERE campus_id = :campus_id
                      AND active = TRUE
                      AND (:accessible IS NULL OR accessible = :accessible)
                      AND (:stair_free IS NULL OR stair_free = :stair_free)
                """),
                {
                    "campus_id": campus_id,
                    "accessible": accessible,
                    "stair_free": stair_free,
                },
            ).mappings().all()

            graph: dict[str, list[dict]] = defaultdict(list)
            for row in rows:
                if row["from_node_id"]:
                    graph[row["from_node_id"]].append(dict(row))

            queue: list[tuple[float, str]] = [(0.0, start_node_id)]
            distances: dict[str, float] = {start_node_id: 0.0}
            previous: dict[str, tuple[str, str]] = {}

            while queue:
                current_distance, current_node = heapq.heappop(queue)
                if current_distance > distances.get(current_node, float('inf')):
                    continue
                if current_node == end_node_id:
                    break

                for edge in graph.get(current_node, []):
                    next_node = edge["to_node_id"]
                    if not next_node or next_node == current_node:
                        continue
                    step_cost = float(edge["distance_meters"] or 0.0)
                    candidate = current_distance + step_cost
                    if candidate < distances.get(next_node, float('inf')):
                        distances[next_node] = candidate
                        previous[next_node] = (current_node, edge["id"])
                        heapq.heappush(queue, (candidate, next_node))

            if end_node_id not in distances:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="No route is available for the selected destination.",
                )

            path: list[dict] = []
            current = end_node_id
            while current in previous:
                previous_node, edge_id = previous[current]
                edge_by_id = {item["id"]: item for item in rows if item["id"] == edge_id}
                edge = edge_by_id.get(edge_id)
                if edge is None:
                    break
                path.append({
                    "edge_id": edge["id"],
                    "from_node_id": edge["from_node_id"],
                    "to_node_id": edge["to_node_id"],
                    "distance_meters": float(edge["distance_meters"] or 0.0),
                    "traversal_type": edge.get("traversal_type"),
                    "accessible": edge.get("accessible"),
                    "stair_free": edge.get("stair_free"),
                })
                current = previous_node
            path.reverse()

            return {
                "campus_id": campus_id,
                "start_node_id": start_node_id,
                "end_node_id": end_node_id,
                "reachable": True,
                "distance_meters": round(float(distances[end_node_id]), 2),
                "path": path,
                "instructions": [
                    {
                        "from_node_id": step["from_node_id"],
                        "to_node_id": step["to_node_id"],
                        "distance_meters": step["distance_meters"],
                        "traversal_type": step["traversal_type"],
                    }
                    for step in path
                ],
            }
    finally:
        engine.dispose()
