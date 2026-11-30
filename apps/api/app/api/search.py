from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import Event, Task, User
from app.services.seed import ensure_user_seed

router = APIRouter(prefix="/search", tags=["search"])

LIMIT_PER_GROUP = 3
TOTAL_LIMIT = 12


@router.get("")
def search(
    q: str = Query(default="", max_length=120),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[dict]:
    term = f"%{q.strip().lower()}%"
    if not q.strip():
        return []

    ensure_user_seed(db, user)
    results: list[dict] = []

    for task in db.scalars(
        select(Task)
        .where(Task.user_id == user.id)
        .where(Task.title.ilike(term) | Task.category.ilike(term))
        .limit(LIMIT_PER_GROUP)
    ).all():
        results.append(
            {
                "type": "task",
                "id": task.id,
                "title": task.title,
                "subtitle": f"{task.priority} priority · {task.category} · {task.due_time}",
                "group": "Tasks",
                "to": "/tasks",
            }
        )

    for event in db.scalars(
        select(Event)
        .where(Event.user_id == user.id)
        .where(Event.title.ilike(term) | Event.place.ilike(term))
        .limit(LIMIT_PER_GROUP)
    ).all():
        results.append(
            {
                "type": "event",
                "id": event.id,
                "title": event.title,
                "subtitle": f"{event.starts_at:%b %d · %H:%M} · {event.place}",
                "group": "Events",
                "to": "/planner",
            }
        )

    return results[:TOTAL_LIMIT]
