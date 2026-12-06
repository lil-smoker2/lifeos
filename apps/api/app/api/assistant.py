import json

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.database import SessionLocal
from app.core.deps import get_current_user
from app.models import AssistantMessage, User
from app.services.assistant import (
    AssistantProviderError,
    answer_prompt,
    build_snapshot,
    stream_answer,
    AssistantMode,
)
from app.services.assistant_memory import (
    MAX_CONTEXT_MESSAGES,
    MAX_HISTORY_MESSAGES,
    purge_expired_messages,
    recent_messages,
)
from app.services.seed import ensure_user_seed

router = APIRouter(prefix="/assistant", tags=["assistant"])


class Ask(BaseModel):
    prompt: str = Field(min_length=1, max_length=2000)
    currency: str = Field(default="USD", pattern=r"^[A-Z]{3}$")
    mode: AssistantMode = Field(default="agentic")


def _ndjson(data: dict) -> str:
    return json.dumps(data, ensure_ascii=False) + "\n"


@router.get("/history")
def assistant_history(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    purge_expired_messages(db)
    messages = recent_messages(db, user.id, MAX_HISTORY_MESSAGES)
    return {
        "messages": [
            {
                "id": message.id,
                "role": message.role,
                "text": message.content,
                "created_at": message.created_at,
            }
            for message in messages
        ]
    }


@router.post("")
def ask(
    payload: Ask,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    ensure_user_seed(db, user)
    try:
        answer = answer_prompt(db, user, payload.prompt.strip(), payload.currency, payload.mode)
    except AssistantProviderError as exc:
        raise HTTPException(
            status_code=502,
            detail="The configured AI provider could not process the request. Check the backend AI settings and try again.",
        ) from exc
    return {"answer": answer}


@router.post("/stream")
def ask_stream(
    payload: Ask,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    ensure_user_seed(db, user)
    purge_expired_messages(db)

    prior_messages = recent_messages(db, user.id, MAX_CONTEXT_MESSAGES)
    history = [
        {"role": message.role, "content": message.content}
        for message in prior_messages
    ]

    user_message = AssistantMessage(
        user_id=user.id,
        role="user",
        content=payload.prompt.strip(),
    )
    db.add(user_message)
    db.commit()
    snapshot = build_snapshot(db, user)
    user_id = user.id

    async def stream():
        chunks = []
        try:
            with SessionLocal() as stream_db:
                stream_user = stream_db.get(User, user_id)
                if stream_user is None:
                    raise AssistantProviderError("The assistant user no longer exists.")
                async for chunk in stream_answer(
                    payload.prompt.strip(),
                    snapshot,
                    payload.currency,
                    history,
                    stream_db,
                    stream_user,
                    mode=payload.mode,
                ):
                    chunks.append(chunk)
                    yield _ndjson({"delta": chunk})

                answer = "".join(chunks).strip()
                if not answer:
                    raise AssistantProviderError("The AI provider returned an empty response.")
                assistant_message = AssistantMessage(
                    user_id=user_id,
                    role="assistant",
                    content=answer,
                )
                stream_db.add(assistant_message)
                stream_db.commit()
                stream_db.refresh(assistant_message)
                yield _ndjson(
                    {
                        "done": True,
                        "created_at": assistant_message.created_at.isoformat(),
                    }
                )
        except AssistantProviderError:
            yield _ndjson(
                {
                    "error": "The configured AI provider could not process the request. Check the backend AI settings and try again."
                }
            )

    return StreamingResponse(
        stream(),
        media_type="application/x-ndjson",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
