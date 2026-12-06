from datetime import UTC, datetime, timedelta

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models import AssistantMessage

MEMORY_RETENTION = timedelta(days=30)
MAX_HISTORY_MESSAGES = 100   # kept in DB
MAX_CONTEXT_MESSAGES = 6     # sent to AI (3 exchanges)


def purge_expired_messages(db: Session, now: datetime | None = None) -> int:
    cutoff = (now or datetime.now(UTC)) - MEMORY_RETENTION
    result = db.execute(
        delete(AssistantMessage).where(AssistantMessage.created_at < cutoff)
    )
    db.commit()
    return result.rowcount or 0


def recent_messages(db: Session, user_id: str, limit: int) -> list[AssistantMessage]:
    messages = db.scalars(
        select(AssistantMessage)
        .where(AssistantMessage.user_id == user_id)
        .order_by(AssistantMessage.id.desc())
        .limit(limit)
    ).all()
    return list(reversed(messages))
