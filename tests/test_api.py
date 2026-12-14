import os
import tempfile
from unittest.mock import patch

from fastapi.testclient import TestClient
import pytest
from py_vapid import Vapid01

_TMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_TMP_DB.close()
_ONITSHA_TMP_DB = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
_ONITSHA_TMP_DB.close()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.name}"
os.environ["ONITSHA_DATABASE_URL"] = f"sqlite:///{_ONITSHA_TMP_DB.name}"
os.environ["ENABLE_SCHEDULER"] = "false"
os.environ["COOKIE_SECURE"] = "false"
os.environ["ADMIN_PASSWORD"] = ""

from app.auth import _FAILED_ATTEMPTS, reset_cached_jwt_secret
from app.config import get_settings
from app.database import Base, OFFICE_ENGINES
from app.main import app
from app.push import _prepare_vapid_private_key, generate_vapid_keypair


@pytest.fixture(autouse=True)
def clean_db():
    """Reset schema and caches before each test."""
    get_settings.cache_clear()
    reset_cached_jwt_secret()
    _FAILED_ATTEMPTS.clear()
    for office_engine in OFFICE_ENGINES.values():
        Base.metadata.drop_all(bind=office_engine)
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
    assert client.get("/api/categories").status_code == 409

    selected = client.post("/api/auth/select-office", json={"office": "awka"})
    assert selected.status_code == 200
    assert selected.json()["office"] == "awka"
    assert client.get("/api/auth/status").json()["office"] == "awka"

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
        assert r.json()["detail"] == "Invalid username or password."
    r_limited = client.post("/api/auth/login", json={"username": "admin", "password": "pass1234"})
    assert r_limited.status_code == 429

    # Clear attempts and log in properly
    _FAILED_ATTEMPTS.clear()
    ok = client.post("/api/auth/login", json={"username": "ADMIN", "password": "pass1234"})
    assert ok.status_code == 200
    assert ok.json()["authenticated"] is True
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200

    # Change password
    chg = client.post(
        "/api/auth/change-credentials",
        json={"current_password": "pass1234", "new_username": "oga", "new_password": "newpass99"},
    )
    assert chg.status_code == 200
    assert chg.json()["username"] == "oga"
    assert chg.json()["office"] == "awka"

    client.post("/api/auth/logout")
    assert client.post("/api/auth/login", json={"username": "oga", "password": "newpass99"}).status_code == 200
    assert client.get("/api/auth/status").json()["office"] is None


def test_stock_adjust_set_history_and_extensible_categories(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200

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
        json={
            "mode": "set",
            "amount": 7,
            "note": "Physical count",
            "confirmation_password": "pass1234",
        },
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
    initial_stock_audit = client.post("/api/audit/stock-movements", json={"password": "pass1234"})
    assert any(
        entry["item_name"] == "3 inch" and entry["mode"] == "initial"
        for entry in initial_stock_audit.json()["items"]
    )


def test_large_stock_reduction_requires_password_and_audit_survives_item_deletion(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200
    categories = client.get("/api/categories").json()
    item = next(i for category in categories if category["name"] == "MDF" for i in category["items"] if i["name"] == "14mm")

    assert client.post(f"/api/items/{item['id']}/stock", json={"mode": "set", "amount": 100}).status_code == 200
    assert client.post(f"/api/items/{item['id']}/stock", json={"mode": "adjust", "amount": -39}).status_code == 200

    needs_password = client.post(f"/api/items/{item['id']}/stock", json={"mode": "adjust", "amount": -25})
    assert needs_password.status_code == 428
    assert needs_password.json()["detail"]["code"] == "password_confirmation_required"
    assert client.get("/api/categories").json()[0]["items"][0]["quantity"] == 61

    rejected = client.post(
        f"/api/items/{item['id']}/stock",
        json={"mode": "adjust", "amount": -25, "confirmation_password": "wrongpass"},
    )
    assert rejected.status_code == 401

    confirmed = client.post(
        f"/api/items/{item['id']}/stock",
        json={"mode": "adjust", "amount": -25, "confirmation_password": "pass1234"},
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["item"]["quantity"] == 36

    wrong_audit_password = client.post("/api/audit/stock-movements", json={"password": "wrongpass"})
    assert wrong_audit_password.status_code == 401
    audit = client.post("/api/audit/stock-movements", json={"password": "pass1234"})
    assert audit.status_code == 200
    assert audit.json()["total"] == 3
    assert audit.json()["items"][0]["actor"] == "admin"
    assert audit.json()["items"][0]["previous_qty"] == 61
    assert audit.json()["items"][0]["new_qty"] == 36

    assert client.delete(f"/api/items/{item['id']}").status_code == 200
    audit_after_delete = client.post("/api/audit/stock-movements", json={"password": "pass1234"})
    assert audit_after_delete.status_code == 200
    assert audit_after_delete.json()["total"] == 3
    assert audit_after_delete.json()["items"][0]["item_name"] == "14mm"


def test_fourth_distinct_reduction_prompts_and_login_restarts_count(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200
    categories = client.get("/api/categories").json()
    item_ids = [item["id"] for category in categories for item in category["items"]][:5]

    for item_id in item_ids:
        assert client.post(f"/api/items/{item_id}/stock", json={"mode": "set", "amount": 100}).status_code == 200
    for item_id in item_ids[:3]:
        assert client.post(f"/api/items/{item_id}/stock", json={"mode": "adjust", "amount": -1}).status_code == 200

    fourth = client.post(f"/api/items/{item_ids[3]}/stock", json={"mode": "adjust", "amount": -1})
    assert fourth.status_code == 428

    confirmed = client.post(
        f"/api/items/{item_ids[3]}/stock",
        json={"mode": "adjust", "amount": -1, "confirmation_password": "pass1234"},
    )
    assert confirmed.status_code == 200

    for item_id in item_ids[:3]:
        assert client.post(f"/api/items/{item_id}/stock", json={"mode": "adjust", "amount": -1}).status_code == 200
    fourth_again = client.post(f"/api/items/{item_ids[4]}/stock", json={"mode": "adjust", "amount": -1})
    assert fourth_again.status_code == 428

    assert client.post("/api/auth/logout").status_code == 200
    assert client.post("/api/auth/login", json={"username": "admin", "password": "pass1234"}).status_code == 200
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200
    new_session_reduction = client.post(
        f"/api/items/{item_ids[4]}/stock",
        json={"mode": "adjust", "amount": -1},
    )
    assert new_session_reduction.status_code == 200


def test_existing_movement_history_backfills_into_audit_log_once(clean_db: TestClient):
    from app.database import OFFICE_SESSIONMAKERS
    from app.models import StockAuditLog
    from app.seed import backfill_stock_audit_history

    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200
    categories = client.get("/api/categories").json()
    item = next(i for category in categories if category["name"] == "MDF" for i in category["items"] if i["name"] == "14mm")
    assert client.post(f"/api/items/{item['id']}/stock", json={"mode": "set", "amount": 10}).status_code == 200

    with OFFICE_SESSIONMAKERS["awka"]() as db:
        db.query(StockAuditLog).delete()
        db.commit()
        backfill_stock_audit_history(db)
        backfill_stock_audit_history(db)
        assert db.query(StockAuditLog).count() == 1

    audit = client.post("/api/audit/stock-movements", json={"password": "pass1234"})
    assert audit.json()["items"][0]["actor"] == "Legacy (not recorded)"


def test_push_notification_toggles_and_delivery(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200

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


def test_office_inventory_is_isolated_and_catalog_matches(clean_db: TestClient):
    client = clean_db
    client.post("/api/auth/setup", json={"username": "admin", "password": "pass1234"})
    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200

    awka_categories = client.get("/api/categories").json()
    awka_item = next(
        item
        for category in awka_categories
        if category["name"] == "MDF"
        for item in category["items"]
        if item["name"] == "14mm"
    )
    client.post(f"/api/items/{awka_item['id']}/stock", json={"mode": "set", "amount": 12})

    assert client.post("/api/auth/select-office", json={"office": "onitsha"}).status_code == 200
    onitsha_categories = client.get("/api/categories").json()
    onitsha_item = next(
        item
        for category in onitsha_categories
        if category["name"] == "MDF"
        for item in category["items"]
        if item["name"] == "14mm"
    )
    assert onitsha_item["quantity"] == 0
    assert [(category["name"], [item["name"] for item in category["items"]]) for category in awka_categories] == [
        (category["name"], [item["name"] for item in category["items"]])
        for category in onitsha_categories
    ]
    client.post(f"/api/items/{onitsha_item['id']}/stock", json={"mode": "set", "amount": 5})
    onitsha_audit = client.post("/api/audit/stock-movements", json={"password": "pass1234"})
    assert onitsha_audit.json()["total"] == 1

    assert client.post("/api/auth/select-office", json={"office": "awka"}).status_code == 200
    awka_audit = client.post("/api/audit/stock-movements", json={"password": "pass1234"})
    assert awka_audit.json()["total"] == 1
    categories = client.get("/api/categories").json()
    awka_item_again = next(
        item
        for category in categories
        if category["name"] == "MDF"
        for item in category["items"]
        if item["name"] == "14mm"
    )
    assert awka_item_again["quantity"] == 12


def test_server_error_page_returns_user_to_home(clean_db: TestClient):
    assert clean_db.get("/health").status_code == 200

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
        assert admin is not None
        admin.token_version += 1
        db.commit()

    response = clean_db.get("/api/categories", headers={"Cookie": f"{COOKIE_NAME}={old_token}"})
    assert response.status_code == 401


def test_database_url_normalization():
    from app.config import Settings

    onitsha_url = "sqlite:///onitsha.db"
    assert Settings(database_url="postgres://u:p@host:5432/db", onitsha_database_url=onitsha_url).database_url == "postgresql+psycopg://u:p@host:5432/db"
    assert Settings(database_url=' "postgresql://u:p@host:5432/db" ', onitsha_database_url=onitsha_url).database_url == "postgresql+psycopg://u:p@host:5432/db"
    assert Settings(database_url="DATABASE_URL=postgresql://u:p@host:5432/db", onitsha_database_url=onitsha_url).database_url == "postgresql+psycopg://u:p@host:5432/db"
    assert Settings(database_url="sqlite:///awka.db", onitsha_database_url="postgres://u:p@host:5432/db").onitsha_database_url == "postgresql+psycopg://u:p@host:5432/db"

    with pytest.raises(ValueError, match="must use separate databases"):
        Settings(database_url="sqlite:///same.db", onitsha_database_url="sqlite:///same.db")

    with pytest.raises(ValueError, match="unresolved Railway reference"):
        Settings(database_url="${{Postgres.DATABASE_URL}}", onitsha_database_url=onitsha_url)

    with pytest.raises(ValueError, match="DATABASE_URL is empty"):
        Settings(database_url="   ", onitsha_database_url=onitsha_url)


