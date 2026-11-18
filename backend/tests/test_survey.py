
import json
import math
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.engine import Engine
from sqlalchemy.pool import StaticPool

import app.dependencies as dependencies
import app.routes.campuses as campus_routes
import app.routes.survey as survey_routes
from app.main import app


def _geojson_type(geometry: str) -> str:
    return json.loads(geometry)["type"].upper()


def _geojson_coordinate(geometry: str, index: int) -> float | None:
    value = json.loads(geometry)["coordinates"][index]
    return float(value)


def _geojson_point_on_line(geometry: str, fraction: float) -> str:
    coordinates = json.loads(geometry)["coordinates"]
    start, end = coordinates[0], coordinates[-1]
    point = [
        start[0] + (end[0] - start[0]) * fraction,
        start[1] + (end[1] - start[1]) * fraction,
    ]
    return json.dumps({"type": "Point", "coordinates": point})


def _geojson_endpoint(geometry: str, first: bool) -> str:
    coordinates = json.loads(geometry)["coordinates"]
    point = coordinates[0] if first else coordinates[-1]
    return json.dumps({"type": "Point", "coordinates": point})


def _geojson_distance(first: str, second: str) -> float:
    first_coordinates = json.loads(first)["coordinates"]
    second_coordinates = json.loads(second)["coordinates"]
    longitude_delta = first_coordinates[0] - second_coordinates[0]
    latitude_delta = first_coordinates[1] - second_coordinates[1]
    return math.hypot(longitude_delta, latitude_delta) * 111_000


def _geojson_line_length(geometry: str) -> float:
    coordinates = json.loads(geometry)["coordinates"]
    return sum(
        math.hypot(
            right[0] - left[0],
            right[1] - left[1],
        ) * 111_000
        for left, right in zip(coordinates, coordinates[1:])
    )


def _is_valid_geojson(geometry: str) -> int:
    value = json.loads(geometry)
    coordinates = value.get("coordinates")
    if value.get("type") == "Point":
        return int(
            isinstance(coordinates, list)
            and len(coordinates) == 2
            and all(isinstance(item, (int, float)) for item in coordinates)
        )
    if value.get("type") == "LineString":
        return int(isinstance(coordinates, list) and len(coordinates) >= 2)
    return 0


@pytest.fixture
def survey_database(monkeypatch, tmp_path) -> Engine:
    """Provide an isolated SQLite database for survey API tests."""

    public_db = tmp_path / "survey_test.sqlite3"

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def attach_public_schema(dbapi_connection, connection_record):
        dbapi_connection.create_function(
            "ST_GeomFromGeoJSON",
            1,
            lambda geometry: geometry,
        )
        dbapi_connection.create_function(
            "ST_SetSRID",
            2,
            lambda geometry, srid: geometry,
        )
        dbapi_connection.create_function("GeometryType", 1, _geojson_type)
        dbapi_connection.create_function("ST_IsValid", 1, _is_valid_geojson)
        dbapi_connection.create_function(
            "ST_AsGeoJSON",
            1,
            lambda geometry: geometry,
        )
        dbapi_connection.create_function(
            "ST_IsEmpty",
            1,
            lambda geometry: int(not json.loads(geometry).get("coordinates")),
        )
        dbapi_connection.create_function(
            "ST_LineInterpolatePoint",
            2,
            _geojson_point_on_line,
        )
        dbapi_connection.create_function(
            "ST_StartPoint",
            1,
            lambda geometry: _geojson_endpoint(geometry, True),
        )
        dbapi_connection.create_function(
            "ST_EndPoint",
            1,
            lambda geometry: _geojson_endpoint(geometry, False),
        )
        dbapi_connection.create_function("ST_Distance", 2, _geojson_distance)
        dbapi_connection.create_function("ST_Length", 1, _geojson_line_length)
        dbapi_connection.create_function(
            "ST_PointOnSurface",
            1,
            lambda geometry: json.dumps({
                "type": "Point",
                "coordinates": json.loads(geometry)["coordinates"][0][0],
            }),
        )
        dbapi_connection.create_function(
            "ST_Y",
            1,
            lambda geometry: _geojson_coordinate(geometry, 1),
        )
        dbapi_connection.create_function(
            "ST_X",
            1,
            lambda geometry: _geojson_coordinate(geometry, 0),
        )
        cursor = dbapi_connection.cursor()
        cursor.execute(
            "ATTACH DATABASE ? AS public",
            (str(public_db),),
        )
        cursor.close()

    @event.listens_for(
        engine,
        "before_cursor_execute",
        retval=True,
    )
    def adapt_sqlite_array_parameters(
        connection,
        cursor,
        statement,
        parameters,
        context,
        executemany,
    ):
        """Convert Python lists to JSON strings for SQLite tests."""

        if isinstance(parameters, tuple):
            parameters = tuple(
                json.dumps(value) if isinstance(value, list) else value
                for value in parameters
            )

        elif isinstance(parameters, dict):
            parameters = {
                key: json.dumps(value) if isinstance(value, list) else value
                for key, value in parameters.items()
            }

        statement = statement.replace("::json", "").replace("::geography", "")
        return statement, parameters

    with engine.begin() as connection:
        connection.execute(text("""
            CREATE TABLE public.users (
                id TEXT PRIMARY KEY,
                email TEXT UNIQUE NOT NULL,
                role TEXT NOT NULL DEFAULT 'student'
            )
        """))

        connection.execute(text("""
            INSERT INTO public.users (id, email, role)
            VALUES
                ('student-a', 'student-a@sru.edu.in', 'student'),
                ('surveyor-a', 'surveyor-a@sru.edu.in', 'surveyor'),
                ('surveyor-b', 'surveyor-b@sru.edu.in', 'surveyor'),
                ('admin-a', 'admin-a@sru.edu.in', 'admin')
        """))

        connection.execute(text("""
            CREATE TABLE public.survey_submissions (
                id TEXT PRIMARY KEY,
                submitted_by TEXT NOT NULL,
                submission_type TEXT NOT NULL,
                category TEXT NOT NULL,
                name TEXT NOT NULL,
                description TEXT,
                building_name TEXT,
                floor_label TEXT,
                room_number TEXT,
                latitude REAL NOT NULL,
                longitude REAL NOT NULL,
                photo_urls JSON NOT NULL DEFAULT '[]',
                status TEXT NOT NULL DEFAULT 'pending',
                reviewed_by TEXT,
                review_notes TEXT,
                reviewed_at TIMESTAMP,
                published_place_id TEXT,
                campus_id TEXT,
                feature_type TEXT NOT NULL DEFAULT 'place',
                geometry TEXT,
                target_building_id TEXT,
                target_floor_id TEXT,
                target_feature_type TEXT,
                target_feature_id TEXT,
                published_building_id TEXT,
                published_route_edge_id TEXT,
                published_route_node_id TEXT,
                published_at TIMESTAMP,
                node_type TEXT,
                pathway_start_node_id TEXT,
                pathway_end_node_id TEXT,
                pathway_traversal_type TEXT,
                pathway_accessible BOOLEAN,
                pathway_covered BOOLEAN,
                pathway_indoor BOOLEAN,
                pathway_stair_free BOOLEAN,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """))

        connection.execute(text("""
            CREATE TABLE public.campuses (
                id TEXT PRIMARY KEY,
                status TEXT NOT NULL
            )
        """))

        connection.execute(text("""
            CREATE TABLE public.route_nodes (
                id TEXT PRIMARY KEY,
                campus_id TEXT NOT NULL,
                building_id TEXT,
                floor_id TEXT,
                place_id TEXT,
                node_type TEXT NOT NULL,
                location TEXT,
                active BOOLEAN NOT NULL DEFAULT 1,
                indoor_x REAL,
                indoor_y REAL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """))

        connection.execute(text("""
            CREATE TABLE public.route_edges (
                id TEXT PRIMARY KEY,
                campus_id TEXT NOT NULL,
                from_node_id TEXT NOT NULL,
                to_node_id TEXT NOT NULL,
                distance_meters REAL NOT NULL,
                traversal_type TEXT NOT NULL,
                accessible BOOLEAN NOT NULL,
                covered BOOLEAN NOT NULL,
                indoor BOOLEAN NOT NULL,
                stair_free BOOLEAN NOT NULL,
                active BOOLEAN NOT NULL DEFAULT 1,
                path_geometry TEXT,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """))

    monkeypatch.setattr(
        dependencies,
        "get_engine",
        lambda: engine,
    )

    monkeypatch.setattr(
        dependencies,
        "decode_access_token",
        lambda token: {"sub": token}
        if token in {
            "student-a",
            "surveyor-a",
            "surveyor-b",
            "admin-a",
        }
        else None,
    )

    monkeypatch.setattr(
        survey_routes,
        "get_engine",
        lambda: engine,
    )
    monkeypatch.setattr(
        campus_routes,
        "get_engine",
        lambda: engine,
    )

    yield engine

    engine.dispose()


@pytest.fixture
def client() -> TestClient:
    return TestClient(app)


def auth_headers(user_id: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {user_id}",
    }


def survey_payload(**overrides) -> dict:
    payload = {
        "submission_type": "new",
        "category": "classroom",
        "name": "Computer Science Room 204",
        "description": "Computer science classroom on the second floor.",
        "building_name": "Computer Science Block",
        "floor_label": "Level 2",
        "room_number": "204",
        "latitude": 17.5440,
        "longitude": 78.5710,
        "photo_urls": [],
    }

    payload.update(overrides)
    return payload


def submit_survey(
    client: TestClient,
    user_id: str,
    **overrides,
):
    return client.post(
        "/api/v1/survey/submissions",
        headers=auth_headers(user_id),
        json=survey_payload(**overrides),
    )


def map_survey_payload(**overrides) -> dict:
    payload = {
        "submission_type": "new",
        "category": "other",
        "name": "Surveyed Junction",
        "description": "A verified map point.",
        "campus_id": "campus-a",
        "feature_type": "navigation_node",
        "geometry": {
            "type": "Point",
            "coordinates": [80.123, 17.456],
        },
        "node_type": "junction",
    }
    payload.update(overrides)
    return payload


def create_test_campus(engine: Engine) -> None:
    with engine.begin() as connection:
        connection.execute(text("""
            INSERT INTO public.campuses (id, status)
            VALUES ('campus-a', 'active')
        """))


def test_survey_submission_requires_authentication(
    client: TestClient,
    survey_database: Engine,
) -> None:
    response = client.post(
        "/api/v1/survey/submissions",
        json=survey_payload(),
    )

    assert response.status_code == 401


def test_student_cannot_submit_survey(
    client: TestClient,
    survey_database: Engine,
) -> None:
    response = submit_survey(client, "student-a")

    assert response.status_code == 403


def test_student_cannot_access_admin_submissions(
    client: TestClient,
    survey_database: Engine,
) -> None:
    response = client.get(
        "/api/v1/survey/admin/submissions",
        headers=auth_headers("student-a"),
    )

    assert response.status_code == 403


def test_surveyor_can_submit_and_list_own_submission(
    client: TestClient,
    survey_database: Engine,
) -> None:
    submission_response = submit_survey(
        client,
        "surveyor-a",
    )

    assert submission_response.status_code == 201

    submission_data = submission_response.json()

    assert submission_data["status"] == "pending"
    assert "id" in submission_data

    list_response = client.get(
        "/api/v1/survey/submissions",
        headers=auth_headers("surveyor-a"),
    )

    assert list_response.status_code == 200

    result = list_response.json()
    submissions = result["items"]

    assert result["total"] == 1
    assert len(submissions) == 1
    assert submissions[0]["id"] == submission_data["id"]
    assert submissions[0]["submitted_by"] == "surveyor-a"
    assert submissions[0]["name"] == "Computer Science Room 204"
    assert submissions[0]["status"] == "pending"

    photo_urls = submissions[0]["photo_urls"]

    if isinstance(photo_urls, str):
        photo_urls = json.loads(photo_urls)

    assert photo_urls == []


def test_navigation_node_submission_approval_publishes_to_route_nodes(
    client: TestClient,
    survey_database: Engine,
) -> None:
    create_test_campus(survey_database)

    response = client.post(
        "/api/v1/survey/submissions",
        headers=auth_headers("surveyor-a"),
        json=map_survey_payload(),
    )

    assert response.status_code == 201
    submission_id = response.json()["id"]
    assert response.json()["status"] == "pending"

    approval = client.patch(
        f"/api/v1/survey/admin/submissions/{submission_id}/review",
        headers=auth_headers("admin-a"),
        json={"status": "approved", "review_notes": "Verified map node."},
    )

    assert approval.status_code == 200
    published_node_id = approval.json()["published_route_node_id"]
    assert published_node_id

    with survey_database.connect() as connection:
        published_node = connection.execute(
            text("""
                SELECT id, campus_id, node_type, active
                FROM public.route_nodes
                WHERE id = :node_id
            """),
            {"node_id": published_node_id},
        ).mappings().one()
        published_submission = connection.execute(
            text("""
                SELECT status, published_route_node_id, published_at
                FROM public.survey_submissions
                WHERE id = :submission_id
            """),
            {"submission_id": submission_id},
        ).mappings().one()

    assert published_node["campus_id"] == "campus-a"
    assert published_node["node_type"] == "junction"
    assert published_node["active"] == 1
    assert published_submission["status"] == "approved"
    assert published_submission["published_route_node_id"] == published_node_id
    assert published_submission["published_at"] is not None

    node_response = client.get(
        "/api/v1/campuses/campus-a/nodes",
        headers=auth_headers("surveyor-a"),
    )
    assert node_response.status_code == 200
    assert published_node_id in {
        node["id"] for node in node_response.json()["items"]
    }


def test_pathway_submission_stores_direction_and_accessibility_data(
    client: TestClient,
    survey_database: Engine,
) -> None:
    create_test_campus(survey_database)
    with survey_database.begin() as connection:
        connection.execute(text("""
            INSERT INTO public.route_nodes (
                id, campus_id, node_type, location, active
            )
            VALUES
                (
                    'node-start', 'campus-a', 'entrance',
                    '{"type":"Point","coordinates":[80.123,17.456]}', 1
                ),
                (
                    'node-end', 'campus-a', 'junction',
                    '{"type":"Point","coordinates":[80.124,17.457]}', 1
                )
        """))

    payload = map_survey_payload(
        feature_type="pathway",
        name="Surveyed Walkway",
        geometry={
            "type": "LineString",
            "coordinates": [
                [80.123, 17.456],
                [80.1235, 17.4565],
                [80.124, 17.457],
            ],
        },
        node_type=None,
        pathway_start_node_id="node-start",
        pathway_end_node_id="node-end",
        pathway_traversal_type="walkway",
        pathway_accessible=True,
        pathway_covered=False,
        pathway_indoor=False,
        pathway_stair_free=True,
    )
    response = client.post(
        "/api/v1/survey/submissions",
        headers=auth_headers("surveyor-a"),
        json=payload,
    )

    assert response.status_code == 201
    submission_id = response.json()["id"]
    with survey_database.connect() as connection:
        saved = connection.execute(
            text("""
                SELECT
                    feature_type,
                    pathway_start_node_id,
                    pathway_end_node_id,
                    pathway_traversal_type,
                    pathway_accessible,
                    pathway_covered,
                    pathway_indoor,
                    pathway_stair_free
                FROM public.survey_submissions
                WHERE id = :submission_id
            """),
            {"submission_id": submission_id},
        ).mappings().one()

    assert saved["feature_type"] == "pathway"
    assert saved["pathway_start_node_id"] == "node-start"
    assert saved["pathway_end_node_id"] == "node-end"
    assert saved["pathway_traversal_type"] == "walkway"
    assert saved["pathway_accessible"] == 1
    assert saved["pathway_covered"] == 0
    assert saved["pathway_indoor"] == 0
    assert saved["pathway_stair_free"] == 1

    approval = client.patch(
        f"/api/v1/survey/admin/submissions/{submission_id}/review",
        headers=auth_headers("admin-a"),
        json={"status": "approved", "review_notes": "Verified pathway."},
    )
    assert approval.status_code == 200
    published_edge_id = approval.json()["published_route_edge_id"]
    assert published_edge_id

    with survey_database.connect() as connection:
        published_edge = connection.execute(
            text("""
                SELECT
                    id,
                    from_node_id,
                    to_node_id,
                    traversal_type,
                    accessible,
                    covered,
                    indoor,
                    stair_free,
                    active
                FROM public.route_edges
                WHERE id = :edge_id
            """),
            {"edge_id": published_edge_id},
        ).mappings().one()

    assert published_edge["from_node_id"] == "node-start"
    assert published_edge["to_node_id"] == "node-end"
    assert published_edge["traversal_type"] == "walkway"
    assert published_edge["accessible"] == 1
    assert published_edge["covered"] == 0
    assert published_edge["indoor"] == 0
    assert published_edge["stair_free"] == 1
    assert published_edge["active"] == 1

    pathways_response = client.get(
        "/api/v1/campuses/campus-a/pathways",
        headers=auth_headers("surveyor-a"),
    )
    assert pathways_response.status_code == 200
    assert published_edge_id in {
        pathway["id"] for pathway in pathways_response.json()["items"]
    }


def test_pathway_submission_requires_endpoints_and_properties(
    client: TestClient,
    survey_database: Engine,
) -> None:
    create_test_campus(survey_database)
    invalid_payload = map_survey_payload(
        feature_type="pathway",
        geometry={
            "type": "LineString",
            "coordinates": [[80.123, 17.456], [80.124, 17.457]],
        },
        node_type=None,
    )

    response = client.post(
        "/api/v1/survey/submissions",
        headers=auth_headers("surveyor-a"),
        json=invalid_payload,
    )

    assert response.status_code == 422
    assert "pathway_start_node_id" in response.json()["detail"]


def test_navigation_node_submission_requires_node_type(
    client: TestClient,
    survey_database: Engine,
) -> None:
    create_test_campus(survey_database)
    response = client.post(
        "/api/v1/survey/submissions",
        headers=auth_headers("surveyor-a"),
        json=map_survey_payload(node_type=None),
    )

    assert response.status_code == 422
    assert "node_type" in response.json()["detail"]


def test_surveyor_cannot_see_another_surveyors_submission(
    client: TestClient,
    survey_database: Engine,
) -> None:
    submission_response = submit_survey(
        client,
        "surveyor-a",
    )

    assert submission_response.status_code == 201

    list_response = client.get(
        "/api/v1/survey/submissions",
        headers=auth_headers("surveyor-b"),
    )

    assert list_response.status_code == 200

    result = list_response.json()

    assert result["total"] == 0
    assert result["items"] == []


def test_surveyor_cannot_access_admin_submissions(
    client: TestClient,
    survey_database: Engine,
) -> None:
    response = client.get(
        "/api/v1/survey/admin/submissions",
        headers=auth_headers("surveyor-a"),
    )

    assert response.status_code == 403


def test_admin_can_list_all_submissions(
    client: TestClient,
    survey_database: Engine,
) -> None:
    first_submission = submit_survey(
        client,
        "surveyor-a",
        name="Computer Science Room 204",
    )

    second_submission = submit_survey(
        client,
        "surveyor-b",
        name="Central Library",
        category="library",
        building_name="Library Block",
        floor_label=None,
        room_number=None,
    )

    assert first_submission.status_code == 201
    assert second_submission.status_code == 201

    response = client.get(
        "/api/v1/survey/admin/submissions",
        headers=auth_headers("admin-a"),
    )

    assert response.status_code == 200

    result = response.json()
    submissions = result["items"]

    assert result["total"] == 2
    assert len(submissions) == 2

    submission_names = {
        submission["name"]
        for submission in submissions
    }

    assert submission_names == {
        "Computer Science Room 204",
        "Central Library",
    }


def test_admin_can_review_submission(
    client: TestClient,
    survey_database: Engine,
) -> None:
    submission_response = submit_survey(
        client,
        "surveyor-a",
    )

    assert submission_response.status_code == 201

    submission_id = submission_response.json()["id"]

    review_response = client.patch(
        f"/api/v1/survey/admin/submissions/{submission_id}/review",
        headers=auth_headers("admin-a"),
        json={
            "status": "approved",
            "review_notes": "Verified successfully.",
        },
    )

    assert review_response.status_code == 200
    assert review_response.json()["status"] == "approved"

    list_response = client.get(
        "/api/v1/survey/admin/submissions",
        headers=auth_headers("admin-a"),
    )

    assert list_response.status_code == 200

    result = list_response.json()
    submissions = result["items"]

    reviewed_submission = next(
        submission
        for submission in submissions
        if submission["id"] == submission_id
    )

    assert reviewed_submission["status"] == "approved"
    assert reviewed_submission["reviewed_by"] == "admin-a"
    assert reviewed_submission["review_notes"] == "Verified successfully."


def test_admin_cannot_review_nonexistent_submission(
    client: TestClient,
    survey_database: Engine,
) -> None:
    response = client.patch(
        "/api/v1/survey/admin/submissions/nonexistent-submission/review",
        headers=auth_headers("admin-a"),
        json={
            "status": "approved",
            "review_notes": "Testing nonexistent submission.",
        },
    )

    assert response.status_code == 404


class FakePublicationResult:
    def __init__(self, value=None):
        self.value = value

    def mappings(self):
        return self

    def first(self):
        return self.value


class FakePublicationConnection:
    def __init__(self, results=None):
        self.calls = []
        self.results = list(results or [])

    def execute(self, statement, parameters=None):
        self.calls.append((str(statement), parameters or {}))
        if self.results:
            return self.results.pop(0)
        return None


def test_navigation_node_publication_creates_route_node():
    connection = FakePublicationConnection()

    submission = {
        "campus_id": "campus-a",
        "feature_type": "navigation_node",
        "submission_type": "new",
        "geometry_json": json.dumps({
            "type": "Point",
            "coordinates": [80.123, 17.456],
        }),
        "node_type": "junction",
        "target_building_id": None,
        "target_floor_id": None,
    }

    result = survey_routes.publish_map_submission(
        connection,
        submission,
    )

    assert result["published_route_node_id"]
    assert result["published_route_edge_id"] is None
    assert len(connection.calls) == 1

    sql, parameters = connection.calls[0]

    assert "INSERT INTO public.route_nodes" in sql
    assert parameters["campus_id"] == "campus-a"
    assert parameters["node_type"] == "junction"


def test_navigation_node_correction_updates_existing_route_node():
    connection = FakePublicationConnection([
        FakePublicationResult(("existing-node",)),
    ])
    submission = {
        "campus_id": "campus-a",
        "feature_type": "navigation_node",
        "submission_type": "correction",
        "target_feature_type": "navigation_node",
        "target_feature_id": "existing-node",
        "geometry_json": json.dumps({
            "type": "Point",
            "coordinates": [80.123, 17.456],
        }),
        "node_type": "doorway",
        "target_building_id": None,
        "target_floor_id": None,
    }

    result = survey_routes.publish_map_submission(connection, submission)

    assert result["published_route_node_id"] == "existing-node"
    assert len(connection.calls) == 1
    sql, parameters = connection.calls[0]
    assert "UPDATE public.route_nodes" in sql
    assert parameters["target_id"] == "existing-node"
    assert parameters["node_type"] == "doorway"


def test_pathway_publication_creates_directed_route_edge():
    connection = FakePublicationConnection([
        FakePublicationResult({
            "start_distance": 1.2,
            "end_distance": 2.1,
            "distance_meters": 25.5,
        })
    ])

    submission = {
        "campus_id": "campus-a",
        "feature_type": "pathway",
        "submission_type": "new",
        "geometry_json": json.dumps({
            "type": "LineString",
            "coordinates": [
                [80.123, 17.456],
                [80.124, 17.457],
            ],
        }),
        "pathway_start_node_id": "node-a",
        "pathway_end_node_id": "node-b",
        "pathway_traversal_type": "walkway",
        "pathway_accessible": True,
        "pathway_covered": False,
        "pathway_indoor": False,
        "pathway_stair_free": True,
    }

    result = survey_routes.publish_map_submission(
        connection,
        submission,
    )

    assert result["published_route_edge_id"]
    assert result["published_route_node_id"] is None
    assert len(connection.calls) == 2

    measurement_sql, measurement_parameters = connection.calls[0]
    insert_sql, insert_parameters = connection.calls[1]

    assert "ST_Distance" in measurement_sql
    assert measurement_parameters["start_node_id"] == "node-a"
    assert measurement_parameters["end_node_id"] == "node-b"

    assert "INSERT INTO public.route_edges" in insert_sql
    assert insert_parameters["start_node_id"] == "node-a"
    assert insert_parameters["end_node_id"] == "node-b"
    assert insert_parameters["distance_meters"] == 25.5
    assert insert_parameters["traversal_type"] == "walkway"


def test_pathway_publication_rejects_geometry_far_from_node():
    from fastapi import HTTPException

    connection = FakePublicationConnection([
        FakePublicationResult({
            "start_distance": 8.0,
            "end_distance": 1.0,
            "distance_meters": 25.5,
        })
    ])

    submission = {
        "campus_id": "campus-a",
        "feature_type": "pathway",
        "submission_type": "new",
        "geometry_json": json.dumps({
            "type": "LineString",
            "coordinates": [
                [80.123, 17.456],
                [80.124, 17.457],
            ],
        }),
        "pathway_start_node_id": "node-a",
        "pathway_end_node_id": "node-b",
        "pathway_traversal_type": "walkway",
        "pathway_accessible": True,
        "pathway_covered": False,
        "pathway_indoor": False,
        "pathway_stair_free": True,
    }

    with pytest.raises(HTTPException) as error:
        survey_routes.publish_map_submission(
            connection,
            submission,
        )

    assert error.value.status_code == 422
    assert len(connection.calls) == 1


def test_pathway_correction_updates_existing_route_edge():
    connection = FakePublicationConnection([
        FakePublicationResult({
            "start_distance": 1.0,
            "end_distance": 1.0,
            "distance_meters": 30.0,
        }),
        FakePublicationResult(("existing-edge",)),
    ])
    submission = {
        "campus_id": "campus-a",
        "feature_type": "pathway",
        "submission_type": "correction",
        "target_feature_type": "pathway",
        "target_feature_id": "existing-edge",
        "geometry_json": json.dumps({
            "type": "LineString",
            "coordinates": [
                [80.123, 17.456],
                [80.124, 17.457],
            ],
        }),
        "pathway_start_node_id": "node-a",
        "pathway_end_node_id": "node-b",
        "pathway_traversal_type": "ramp",
        "pathway_accessible": True,
        "pathway_covered": True,
        "pathway_indoor": False,
        "pathway_stair_free": True,
    }

    result = survey_routes.publish_map_submission(connection, submission)

    assert result["published_route_edge_id"] == "existing-edge"
    assert len(connection.calls) == 2
    update_sql, parameters = connection.calls[1]
    assert "UPDATE public.route_edges" in update_sql
    assert parameters["target_id"] == "existing-edge"
    assert parameters["start_node_id"] == "node-a"
    assert parameters["end_node_id"] == "node-b"
    assert parameters["traversal_type"] == "ramp"
