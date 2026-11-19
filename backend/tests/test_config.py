from app.config import Settings


LOCAL_DEVELOPMENT_ORIGINS = {
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
}


def test_development_cors_includes_both_frontend_ports_and_configured_origins():
    settings = Settings(
        app_env="development",
        frontend_origins="https://campus.example.edu,http://localhost:3000",
    )

    assert set(settings.cors_origins) == (
        LOCAL_DEVELOPMENT_ORIGINS | {"https://campus.example.edu"}
    )


def test_production_cors_preserves_only_configured_origins():
    settings = Settings(
        app_env="production",
        frontend_origins=(
            "https://campus.example.edu,https://admin.example.edu"
        ),
    )

    assert settings.cors_origins == [
        "https://campus.example.edu",
        "https://admin.example.edu",
    ]
