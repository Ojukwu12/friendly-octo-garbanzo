import asyncio
from contextlib import asynccontextmanager, suppress
import logging
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import Base, OFFICE_ENGINES, OFFICE_SESSIONMAKERS
from app.routers.audit_router import router as audit_router
from app.routers.auth_router import router as auth_router
from app.routers.inventory_router import router as inventory_router
from app.routers.push_router import router as push_router
from app.seed import backfill_stock_audit_history, daily_summary_loop, seed_initial_data

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize schema, seed data, and run daily summary background loop."""
    settings = get_settings()
    for office, office_engine in OFFICE_ENGINES.items():
        Base.metadata.create_all(bind=office_engine)
        with OFFICE_SESSIONMAKERS[office]() as db:
            seed_initial_data(db, seed_admin=office == "awka")
            backfill_stock_audit_history(db)

    stop_event = asyncio.Event()
    scheduler_task = None
    if settings.enable_scheduler:
        scheduler_task = asyncio.create_task(daily_summary_loop(stop_event))

    try:
        yield
    finally:
        stop_event.set()
        if scheduler_task is not None:
            scheduler_task.cancel()
            with suppress(asyncio.CancelledError):
                await scheduler_task


app = FastAPI(title="WoodStock Inventory", lifespan=lifespan)

settings = get_settings()
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(auth_router)
app.include_router(audit_router)
app.include_router(inventory_router)
app.include_router(push_router)


def _origin_tuple(origin: str) -> tuple[str, str, int | None] | None:
    """Normalize a web origin for strict comparison."""
    try:
        parsed = urlsplit(origin)
        if parsed.scheme not in {"http", "https"} or not parsed.hostname:
            return None
        if parsed.path or parsed.query or parsed.fragment or parsed.username or parsed.password:
            return None
        port = parsed.port
        if port is None:
            port = 443 if parsed.scheme == "https" else 80
        return parsed.scheme.lower(), parsed.hostname.lower(), port
    except ValueError:
        return None


@app.middleware("http")
async def validate_api_origin(request: Request, call_next):
    """Reject browser API requests from origins that are not explicitly trusted."""
    origin = request.headers.get("origin")
    if request.url.path.startswith("/api/") and origin:
        forwarded_proto = request.headers.get("x-forwarded-proto", request.url.scheme)
        expected_origin = _origin_tuple(f"{forwarded_proto}://{request.headers.get('host', '')}")
        allowed_origins = {
            parsed
            for value in get_settings().allowed_origins
            if (parsed := _origin_tuple(value)) is not None
        }
        if expected_origin is not None:
            allowed_origins.add(expected_origin)
        if _origin_tuple(origin) not in allowed_origins:
            return JSONResponse(
                status_code=403,
                content={"detail": "Requests from this origin are not allowed."},
            )
    return await call_next(request)


@app.exception_handler(StarletteHTTPException)
async def handle_http_error(request: Request, exc: StarletteHTTPException):
    """Keep API errors machine-readable and show a recovery page for browser routes."""
    if request.url.path.startswith("/api/"):
        return JSONResponse(
            status_code=exc.status_code,
            content={"detail": exc.detail},
            headers=exc.headers,
        )
    if exc.status_code == 404:
        page = STATIC_DIR / "404.html"
        return HTMLResponse(page.read_text(encoding="utf-8"), status_code=404)
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


@app.exception_handler(Exception)
async def handle_unexpected_error(request: Request, exc: Exception):
    """Hide internal errors from clients while preserving API response shape."""
    logger.error(
        "Unhandled server error for %s %s",
        request.method,
        request.url.path,
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    if request.url.path.startswith("/api/"):
        return JSONResponse(status_code=500, content={"detail": "An unexpected server error occurred."})
    page = STATIC_DIR / "500.html"
    return HTMLResponse(page.read_text(encoding="utf-8"), status_code=500)


@app.get("/health")
def health_check() -> dict:
    """Healthcheck endpoint for Railway."""
    return {"status": "ok"}


@app.get("/sw.js")
def service_worker() -> FileResponse:
    """Serve the PWA Service Worker at root scope without aggressive caching."""
    return FileResponse(
        STATIC_DIR / "sw.js",
        media_type="application/javascript",
        headers={"Cache-Control": "no-cache", "Service-Worker-Allowed": "/"},
    )


@app.get("/manifest.json")
def web_manifest() -> FileResponse:
    """Serve PWA web app manifest."""
    return FileResponse(STATIC_DIR / "manifest.json", media_type="application/manifest+json")


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def serve_index() -> FileResponse:
    """Serve the lightweight single-page PWA."""
    return FileResponse(STATIC_DIR / "index.html")
