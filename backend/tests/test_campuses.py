
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine
from sqlalchemy.pool import StaticPool

import app.dependencies as dependencies
import app.routes.campuses as campus_routes
from app.main import app


@pytest.fixture
def campus_database(monkeypatch, tmp_path) -> Engine:
    """Provide an isolated SQLite database for campus authentication tests."""

    public_db = tmp_path / "public.sqlite"

    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    from sqlalchemy import event

    @event.listens_for(engine, "connect")
    def attach_public_schema(dbapi_connection, connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute(
            "ATTACH DATABASE ? AS public",
            (str(public_db),),
        )
        cursor.close()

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
                ('admin-a', 'admin-a@sru.edu.in', 'admin')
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
        if token in {"student-a", "surveyor-a", "admin-a"}
        else None,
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
    return {"Authorization": f"Bearer {user_id}"}


def campus_payload(**overrides) -> dict:
    payload = {
        "name": "SR University",
        "slug": "sr-university",
        "description": "Official campus map.",
        "address": "SR University, Warangal, Telangana, India",
        "timezone": "Asia/Kolkata",
    }

    payload.update(overrides)
    return payload


def test_campus_routes_are_registered(client: TestClient) -> None:
    schema = app.openapi()
    paths = schema["paths"]

    assert "/api/v1/campuses" in paths
    assert "/api/v1/campuses/{campus_id}" in paths
    assert "/api/v1/campuses/{campus_id}/map" in paths

    assert "get" in paths["/api/v1/campuses"]
    assert "post" in paths["/api/v1/campuses"]

    assert "get" in paths["/api/v1/campuses/{campus_id}"]
    assert "get" in paths["/api/v1/campuses/{campus_id}/map"]


def test_campus_list_requires_authentication(
    client: TestClient,
    campus_database: Engine,
) -> None:
    response = client.get("/api/v1/campuses")

    assert response.status_code == 401


def test_student_cannot_create_campus(
    client: TestClient,
    campus_database: Engine,
) -> None:
    response = client.post(
        "/api/v1/campuses",
        headers=auth_headers("student-a"),
        json=campus_payload(),
    )

    assert response.status_code == 403


def test_surveyor_cannot_create_campus(
    client: TestClient,
    campus_database: Engine,
) -> None:
    response = client.post(
        "/api/v1/campuses",
        headers=auth_headers("surveyor-a"),
        json=campus_payload(),
    )

    assert response.status_code == 403


def test_admin_cannot_create_campus_with_only_one_coordinate(
    client: TestClient,
    campus_database: Engine,
) -> None:
    response = client.post(
        "/api/v1/campuses",
        headers=auth_headers("admin-a"),
        json=campus_payload(latitude=17.5440),
    )

    assert response.status_code == 422
    assert "Latitude and longitude must be provided together." in response.text


def test_campus_coordinates_outside_valid_range_are_rejected(
    client: TestClient,
    campus_database: Engine,
) -> None:
    response = client.post(
        "/api/v1/campuses",
        headers=auth_headers("admin-a"),
        json=campus_payload(
            latitude=120,
            longitude=78.5710,
        ),
    )

    assert response.status_code == 422
