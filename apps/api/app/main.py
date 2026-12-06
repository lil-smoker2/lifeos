import asyncio
from contextlib import asynccontextmanager, suppress

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.auth import router as auth_router
from app.api.automation import router as automation_router
from app.api.budget import router as budget_router
from app.api.courses import router as courses_router
from app.api.study_timetable import router as study_timetable_router
from app.api.events import router as events_router
from app.api.goals import router as goals_router
from app.api.health import router as health_router
from app.api.healthlog import router as healthlog_router
from app.api.search import router as search_router
from app.api.alerts import router as alerts_router
from app.api.assistant import router as assistant_router
from app.api.summary import router as summary_router
from app.api.tasks import router as tasks_router
from app.api.transactions import router as transactions_router
from app.core.config import get_settings
from app.core.database import SessionLocal
from app.services.assistant_memory import purge_expired_messages

settings = get_settings()


def _purge_expired_assistant_memory() -> None:
    with SessionLocal() as db:
        purge_expired_messages(db)


async def _assistant_memory_cleanup_loop() -> None:
    while True:
        await asyncio.to_thread(_purge_expired_assistant_memory)
        await asyncio.sleep(60 * 60)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    cleanup_task = asyncio.create_task(_assistant_memory_cleanup_loop())
    try:
        yield
    finally:
        cleanup_task.cancel()
        with suppress(asyncio.CancelledError):
            await cleanup_task


app = FastAPI(
    title=settings.app_name,
    version="0.1.0",
    description="Backend for the LifeOS personal dashboard.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(health_router, prefix=settings.api_prefix)
app.include_router(auth_router, prefix=settings.api_prefix)
app.include_router(tasks_router, prefix=settings.api_prefix)
app.include_router(events_router, prefix=settings.api_prefix)
app.include_router(transactions_router, prefix=settings.api_prefix)
app.include_router(courses_router, prefix=settings.api_prefix)
app.include_router(study_timetable_router, prefix=settings.api_prefix)
app.include_router(goals_router, prefix=settings.api_prefix)
app.include_router(healthlog_router, prefix=settings.api_prefix)
app.include_router(summary_router, prefix=settings.api_prefix)
app.include_router(search_router, prefix=settings.api_prefix)
app.include_router(alerts_router, prefix=settings.api_prefix)
app.include_router(assistant_router, prefix=settings.api_prefix)
app.include_router(automation_router, prefix=settings.api_prefix)
app.include_router(budget_router, prefix=settings.api_prefix)


@app.get("/")
def root() -> dict[str, str]:
    return {
        "name": settings.app_name,
        "docs": "/docs",
        "health": f"{settings.api_prefix}/health",
    }
