import asyncio
from contextlib import asynccontextmanager, suppress
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.database import Base, SessionLocal, engine
from app.routers.auth_router import router as auth_router
from app.routers.inventory_router import router as inventory_router
from app.routers.push_router import router as push_router
from app.seed import daily_summary_loop, seed_initial_data

BASE_DIR = Path(__file__).resolve().parent.parent
STATIC_DIR = BASE_DIR / "static"


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Initialize schema, seed data, and run daily summary background loop."""
    settings = get_settings()
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed_initial_data(db)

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

app.include_router(auth_router)
app.include_router(inventory_router)
app.include_router(push_router)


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
