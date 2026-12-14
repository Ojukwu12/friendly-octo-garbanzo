import os
import tempfile
from unittest.mock import patch

from fastapi.testclient import TestClient
import pytest
from py_vapid import Vapid01

_TMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TMP_DB.close()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.name}"
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["COOKIE_SECURE"] = "false"
os.environ["ADMIN_PASSWORD"] = ""

from app.auth import _FAILED_ATTEMPTS, reset_cached_jwt_secret
from app.config import get_settings
from app.database import Base, engine
from app.main import app
from app.push import _prepare_vapid_private_key, generate_vapid_keypair


@pytest.fixture(autouse=True)
def clean_db():
    """Reset schema and caches before each test."""
    get_settings.cache_clear()
    reset_cached_jwt_secret()
    _FAILED_ATTEMPTS.clear()
    Base.metadata.drop_all(bind=engine)
    with TestClient(app) as client:
        yield client


def test_seeded_wood_categories_and_auth_flow(clean_db: TestClient):
    client = clean_db

    # Needs one-time setup initially
    status = client.get("/api/auth/status").json()
    assert status["needs_setup"] is True
    assert status["authenticated"] is False

    # Protected routes reject unauthenticated access
    assert client.get("/api/categories").status_code == 401

    # Complete setup
    res = client.post("/api/auth/setup", json={"username": "Boss", "password": "secret123"})
    assert res.status_code == 200
    assert res.json()["authenticated"] is True
    assert res.json()["username"] == "boss"

    # Second setup attempt is forbidden
    res2 = client.post("/api/auth/setup", json={"username": "other", "password": "secret123"})
    assert res2.status_code == 403

    # Verify all 6 categories and 14 variations are seeded
    cats = client.get("/api/categories").json()
    assert len(cats) == 6
    by_name = {c["name"]: [i["name"] for i in c["items"]] for c in cats}
    assert by_name == {
        "MDF": ["14mm", "8mm", "2mm"],
        "Blockboard": ["14mm"],
        "HDF": ["14mm", "7mm", "2mm"],
        "UV": ["14mm"],
        "Marine": ["14mm"],
        "Bintangore": ["13mm", "7mm", "3mm", "1.8mm"],
    }


def test_login_rate_limiting_and_credentials_change(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    client.post("/api/auth/logout")
    assert client.get("/api/categories").status_code == 401

    # 5 failed logins trigger rate limit on the 6th
    for _ in range(5):
        r = client.post("/api/auth/login", json={"username": "admin", "password": "wrong"})
        assert r.status_code == 401
    r_limited = client.post("/api/auth/login", json={"username": "admin", "password": "pass1234"})
    assert r_limited.status_code == 429

    # Clear attempts and log in properly
    _FAILED_ATTEMPTS.clear()
    ok = client.post("/api/auth/login", json={"username": "ADMIN", "password": "pass1234"})
    assert ok.status_code == 200
    assert ok.json()["authenticated"] is True

    # Change password
    chg = client.post(
        "/api/auth/change-credentials",
        json={"current_password": "pass1234", "new_username": "oga", "new_password": "newpass99"},
    )
    assert chg.status_code == 200
    assert chg.json()["username"] == "oga"

    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"username": "oga", "password": "newpass99"}).status_code == 200


def test_stock_adjust_set_history_and_extensible_categories(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})

    cats = client.get("/api/categories").json()
    mdf_14 = next(i for c in cats if c["name"] == "MDF" for i in c["items"] if i["name"] == "14mm")

    # Adjust +50
    r1 = client.post(
        f"/api/items/{mdf_14['id']}/stock",
        json={"mode": "adjust", "amount": 50, "note": "Restock"},
    )
    assert r1.status_code == 200
    assert r1.json()["item"]["quantity"] == 50
    assert r1.json()["item"]["is_low_stock"] is False

    # Adjust -12
    r2 = client.post(
        f"/api/items/{mdf_14['id']}/stock",
        json={"mode": "adjust", "amount": -12, "note": "Sale"},
    )
    assert r2.status_code == 200
    assert r2.json()["item"]["quantity"] == 38
    assert r2.json()["movement"]["delta"] == -12

    # Cannot go below 0
    r_neg = client.post(
        f"/api/items/{mdf_14['id']}/stock",
        json={"mode": "adjust", "amount": -100},
    )
    assert r_neg.status_code == 400

    # Set exact count
    r3 = client.post(
        f"/api/items/{mdf_14['id']}/stock",
        json={"mode": "set", "amount": 7, "note": "Physical count"},
    )
    assert r3.status_code == 200
    assert r3.json()["item"]["quantity"] == 7
    assert r3.json()["item"]["is_low_stock"] is True
    assert r3.json()["movement"]["delta"] == -31

    # Movement history
    hist = client.get(f"/api/items/{mdf_14['id']}/movements").json()
    assert len(hist) == 3
    assert hist[0]["new_qty"] == 7

    # Add a new category (Nails) and item
    cat_res = client.post("/api/categories", json={"name": "Nails", "unit": "kg"})
    assert cat_res.status_code == 201
    nails_id = cat_res.json()["id"]

    item_res = client.post(
        "/api/items",
        json={"category_id": nails_id, "name": "3 inch", "quantity": 25, "low_stock_threshold": 5},
    )
    assert item_res.status_code == 201
    assert item_res.json()["quantity"] == 25


def test_push_notification_toggles_and_delivery(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})

    no_devices = client.post("/api/push/test")
    assert no_devices.json() == {"sent": 0, "subscription_count": 0}

    # Subscribe a mock device
    key_res = client.get("/api/push/vapid-public-key")
    assert key_res.status_code == 200
    assert len(key_res.json()["publicKey"]) > 20

    sub_res = client.post(
        "/api/push/subscribe",
        json={
            "endpoint": "https://push.example.test/sub/1",
            "keys": {"p256dh": "test-p256dh", "auth": "test-auth"},
        },
    )
    assert sub_res.status_code == 200
    assert sub_res.json()["subscription_count"] == 1

    with patch("app.push.webpush") as mock_webpush:
        test_delivery = client.post("/api/push/test")
    assert test_delivery.json() == {"sent": 1, "subscription_count": 1}
    assert isinstance(mock_webpush.call_args.kwargs["vapid_private_key"], Vapid01)

    with patch("app.push.webpush", side_effect=RuntimeError("push endpoint unavailable")):
        failed_delivery = client.post("/api/push/test")
    assert failed_delivery.json() == {"sent": 0, "subscription_count": 1}

    cats = client.get("/api/categories").json()
    uv_14 = next(i for c in cats if c["name"] == "UV" for i in c["items"] if i["name"] == "14mm")

    # With both stock_change & low_stock enabled, setting qty=5 fires 2 notifications
    with patch("app.push.webpush") as mock_webpush:
        client.post(f"/api/items/{uv_14['id']}/stock", json={"mode": "set", "amount": 5, "note": "Sale"})
        assert mock_webpush.call_count == 2

    # Turn off stock_change_enabled -> only low_stock fires
    client.patch("/api/push/settings", json={"stock_change_enabled": False})
    with patch("app.push.webpush") as mock_webpush:
        client.post(f"/api/items/{uv_14['id']}/stock", json={"mode": "set", "amount": 4})
        assert mock_webpush.call_count == 1
        assert "Low Stock Alert" in mock_webpush.call_args.kwargs["data"]

    # Turn off low_stock_enabled -> 0 notifications fire on stock change
    client.patch("/api/push/settings", json={"low_stock_enabled": False})
    with patch("app.push.webpush") as mock_webpush:
        client.post(f"/api/items/{uv_14['id']}/stock", json={"mode": "set", "amount": 3})
        assert mock_webpush.call_count == 0

    # Daily summary manual trigger works
    with patch("app.push.webpush") as mock_webpush:
        summary = client.post("/api/push/daily-summary-now")
        assert summary.status_code == 200
        assert summary.json()["sent"] is True
        assert mock_webpush.call_count == 1


def test_vapid_private_pem_with_escaped_newlines_is_prepared():
    _, private_pem = generate_vapid_keypair()

    prepared = _prepare_vapid_private_key(private_pem.replace("\n", r"\n"))

    assert isinstance(prepared, Vapid01)


def test_pwa_and_health_endpoints(clean_db: TestClient):
    client = clean_db
    assert client.get("/health").json() == {"status": "ok"}
    assert client.get("/").status_code == 200
    assert client.get("/manifest.json").status_code == 200
    sw = client.get("/sw.js")
    assert sw.status_code == 200
    assert sw.headers.get("service-worker-allowed") == "/"
    assert client.get("/static/styles.css").status_code == 200
    assert client.get("/static/app.js").status_code == 200
    assert client.get("/static/icon.svg").status_code == 200


def test_unknown_pages_and_api_paths_keep_separate_error_responses(clean_db: TestClient):
    page_error = clean_db.get("/missing-page")
    assert page_error.status_code == 404
    assert "url=/" in page_error.text
    assert "Go to the home page" in page_error.text

    api_error = clean_db.get("/api/missing-endpoint")
    assert api_error.status_code == 404
    assert api_error.json() == {"detail": "Not Found"}


def test_api_rejects_unknown_browser_origins_without_changing_data(clean_db: TestClient):
    denied = clean_db.post(
        "/api/auth/setup",
        headers={"Origin": "https://untrusted.example"},
        json={"username": "admin", "password": "pass1234"},
    )
    assert denied.status_code == 403
    assert clean_db.get("/api/auth/status").json()["needs_setup"] is True

    allowed = clean_db.post(
        "/api/auth/setup",
        headers={"Origin": "http://testserver"},
        json={"username": "admin", "password": "pass1234"},
    )
    assert allowed.status_code == 200


def test_server_error_page_returns_user_to_home(clean_db: TestClient):
    def raise_error():
        raise RuntimeError("private server detail")

    app.add_api_route("/_test/server-error", raise_error, methods=["GET"])
    error_route = app.router.routes[-1]
    try:
        response = TestClient(app, raise_server_exceptions=False).get("/_test/server-error")
    finally:
        app.router.routes = [route for route in app.router.routes if route is not error_route]

    assert response.status_code == 500
    assert "url=/" in response.text
    assert "private server detail" not in response.text


def test_stale_admin_token_is_rejected_after_token_version_changes(clean_db: TestClient):
    from app.auth import COOKIE_NAME
    from app.database import SessionLocal
    from app.models import AdminUser

    clean_db.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    old_token = clean_db.cookies.get(COOKIE_NAME)

    with SessionLocal() as db:
        admin = db.query(AdminUser).first()
        admin.token_version += 1
        db.commit()

    response = clean_db.get("/api/categories", headers={"Cookie": f"{COOKIE_NAME}={old_token}"})
    assert response.status_code == 401


def test_database_url_normalization():
    from app.config import Settings

    assert Settings(database_url="postgres://u:p@host:5432/db").database_url == "postgresql+psycopg://u:p@host:5432/db"
    assert Settings(database_url=' "postgresql://u:p@host:5432/db" ').database_url == "postgresql+psycopg://u:p@host:5432/db"
    assert Settings(database_url="DATABASE_URL=postgresql://u:p@host:5432/db").database_url == "postgresql+psycopg://u:p@host:5432/db"

    with pytest.raises(ValueError, match="unresolved Railway reference"):
        Settings(database_url="${{Postgres.DATABASE_URL}}")

    with pytest.raises(ValueError, match="DATABASE_URL is empty"):
        Settings(database_url="   ")


