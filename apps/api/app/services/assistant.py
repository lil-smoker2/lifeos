import json
import os
from datetime import date
from typing import Literal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models import Course, FoodTimetable, Goal, HealthLog, Note, SavedItem, Task, Transaction, User

settings = get_settings()

AssistantMode = Literal["normal", "agentic"]

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
MEAL_TYPES = ["breakfast", "lunch", "supper"]

# ── keyword sets for lazy context injection ──────────────────────────────────
_FOOD_KEYS   = {"food", "meal", "eat", "breakfast", "lunch", "supper", "timetable",
                "ugali", "rice", "indomie", "chapati", "sukuma", "beans", "eggs",
                "uji", "porridge", "cook", "hungry", "diet", "menu", "week"}
_TASK_KEYS   = {"task", "due", "today", "todo", "remind", "deadline", "pending"}
_MONEY_KEYS  = {"money", "financ", "budget", "spend", "wallet", "balance",
                "income", "expense", "saving", "cost", "price", "afford"}
_HEALTH_KEYS = {"health", "step", "sleep", "water", "exercise", "gym",
                "fitness", "workout"}
_LEARN_KEYS  = {"study", "course", "learn", "lesson", "lecture", "class",
                "assignment", "exam"}
_GOAL_KEYS   = {"goal", "habit", "target", "progress", "track", "achieve"}

# Data folder
_DATA_FOLDER = os.path.normpath(
    os.path.join(os.path.dirname(__file__), "..", "..", "..", "user data")
)
_EXCLUDED = {"api keys and secret keys.txt"}


class AssistantProviderError(RuntimeError):
    pass


def _money(value: float, currency: str = "USD") -> str:
    code = currency.upper()
    if code in {"KES", "KSH"}:
        return f"KSh {value:,.0f}"
    if code == "USD":
        return f"${value:,.0f}"
    return f"{code} {value:,.0f}"


def _day_index(value: str) -> int | None:
    """Resolve a day name, including today/tomorrow, to a Monday-based index."""
    key = str(value or "").strip().lower()
    if key in {"today", "tod"}:
        return date.today().weekday()
    if key in {"tomorrow", "tom"}:
        return (date.today().weekday() + 1) % 7
    key = key[:3]
    for index, day in enumerate(DAYS):
        if day.lower() == key:
            return index
    return None


def _food_file_hint() -> str:
    """Return a short excerpt from the food prices file (~30 tokens)."""
    if not os.path.isdir(_DATA_FOLDER):
        return ""
    for filename in sorted(os.listdir(_DATA_FOLDER)):
        if filename in _EXCLUDED:
            continue
        if not filename.lower().endswith((".txt", ".md")):
            continue
        path = os.path.join(_DATA_FOLDER, filename)
        if not os.path.isfile(path):
            continue
        try:
            content = open(path, encoding="utf-8").read().strip()
            hint = content[:400].replace("\n", " | ")
            return f"User food data: {hint}"
        except Exception:
            pass
    return ""


def _meal_plan_context(db: Session, user: User, currency: str) -> str:
    """Return a short summary of the user's food timetable for context."""
    rows = list(db.scalars(
        select(FoodTimetable).where(FoodTimetable.user_id == user.id)
    ).all())
    if not rows:
        return "Food timetable: empty."
    planned = {(r.day_of_week, r.meal_type): r for r in rows}
    parts = []
    for idx, day in enumerate(DAYS):
        slots = []
        for mt in MEAL_TYPES:
            r = planned.get((idx, mt))
            slots.append(f"{mt[0]}:{r.meal if r else '—'}")
        parts.append(f"{day}({','.join(slots)})")
    return "Timetable: " + " ".join(parts)


def _matches(text: str, keywords: set) -> bool:
    t = text.lower()
    return any(k in t for k in keywords)


def _build_system_prompt(
    prompt: str,
    snapshot: dict,
    currency: str,
    db: Session,
    user: User,
) -> str:
    """Build the smallest useful system prompt for this specific message."""
    lines: list[str] = [
        "You are the LifeOS personal assistant. Answer concisely.",
        f"User: {len(snapshot['open_tasks'])} open tasks, "
        f"balance {_money(snapshot['balance'], currency)}, "
        f"learning {snapshot['learning']}%.",
    ]

    if _matches(prompt, _TASK_KEYS):
        tasks = snapshot["open_tasks"][:5]
        if tasks:
            lines.append("Open tasks: " + "; ".join(
                f"{t.title}({t.priority},{t.due_time})" for t in tasks
            ))
        else:
            lines.append("No open tasks.")

    if _matches(prompt, _MONEY_KEYS):
        lines.append(
            f"Finance: income {_money(snapshot['income'], currency)}, "
            f"expenses {_money(snapshot['expenses'], currency)}, "
            f"savings {_money(snapshot['savings'], currency)}."
        )

    if _matches(prompt, _HEALTH_KEYS) and snapshot["health"]:
        h = snapshot["health"]
        lines.append(
            f"Health: {h.steps:,} steps, "
            f"{round(h.sleep_minutes/60,1)}h sleep, "
            f"{round(h.water_ml/1000,1)}L water."
        )

    if _matches(prompt, _LEARN_KEYS):
        courses = snapshot["courses"][:4]
        if courses:
            lines.append("Courses: " + "; ".join(
                f"{c.name} {c.lessons_done}/{c.lessons_total}" for c in courses
            ))

    if _matches(prompt, _GOAL_KEYS):
        goals = snapshot["goals"][:4]
        if goals:
            lines.append("Goals: " + "; ".join(
                f"{g.title} {min(100,round(g.current/g.target*100))}%" for g in goals
            ))

    if _matches(prompt, _FOOD_KEYS):
        rows = list(db.scalars(
            select(FoodTimetable).where(FoodTimetable.user_id == user.id)
        ).all())
        if rows:
            planned = {(r.day_of_week, r.meal_type): r for r in rows}
            parts = []
            for idx, day in enumerate(DAYS):
                slots = []
                for mt in MEAL_TYPES:
                    r = planned.get((idx, mt))
                    slots.append(f"{mt[0]}:{r.meal if r else '—'}")
                parts.append(f"{day}({','.join(slots)})")
            lines.append("Timetable: " + " ".join(parts))
        else:
            lines.append("Food timetable: empty.")

        items = list(db.scalars(
            select(SavedItem).where(
                SavedItem.user_id == user.id, SavedItem.kind == "food"
            )
        ).all())
        if items:
            lines.append("Food items: " + ", ".join(
                f"{i.name}({_money(i.price, currency)}/{i.unit})" for i in items[:12]
            ))
        else:
            hint = _food_file_hint()
            if hint:
                lines.append(hint)

        lines.append(
            "Tools: set_meal(day,meal_type,meal,cost?) or clear_meal(day,meal_type). "
            "Return tool calls, not prose, when modifying."
        )

    return "\n".join(lines)


def build_snapshot(db: Session, user: User) -> dict:
    tasks = list(db.scalars(select(Task).where(Task.user_id == user.id)).all())
    courses = list(db.scalars(select(Course).where(Course.user_id == user.id)).all())
    goals = list(db.scalars(select(Goal).where(Goal.user_id == user.id)).all())
    txns = list(db.scalars(select(Transaction).where(Transaction.user_id == user.id)).all())
    health = db.scalar(select(HealthLog).where(HealthLog.user_id == user.id).order_by(HealthLog.log_date.desc()))
    notes = list(db.scalars(select(Note).where(Note.user_id == user.id)).all())

    open_tasks = [task for task in tasks if not task.done]
    lessons_done = sum(course.lessons_done for course in courses)
    lessons_total = sum(course.lessons_total for course in courses)
    learning = round((lessons_done / lessons_total) * 100) if lessons_total else 0

    income = sum(row.amount_minor for row in txns if row.type == "income") / 100
    expenses = sum(row.amount_minor for row in txns if row.type == "expense") / 100
    savings = sum(row.amount_minor for row in txns if row.type == "savings") / 100
    balance = income - expenses

    return {
        "tasks": tasks,
        "open_tasks": open_tasks,
        "courses": courses,
        "goals": goals,
        "health": health,
        "notes": notes,
        "learning": learning,
        "lessons_done": lessons_done,
        "lessons_total": lessons_total,
        "income": income,
        "expenses": expenses,
        "savings": savings,
        "balance": balance,
    }


def rule_based_answer(prompt: str, snapshot: dict, currency: str = "USD") -> str:
    text = prompt.lower()
    open_tasks = snapshot["open_tasks"]

    if any(word in text for word in ("task", "due", "today")):
        if not open_tasks:
            return "You are all caught up — no open tasks."
        listing = "; ".join(f"{task.title} at {task.due_time}" for task in open_tasks[:3])
        return f"You have {len(open_tasks)} open tasks. Next: {listing}."

    if any(word in text for word in ("study", "course", "learn")):
        next_course = next((course for course in snapshot["courses"] if course.lessons_done < course.lessons_total), None)
        if next_course is None:
            return f"Overall learning progress is {snapshot['learning']}%. Every course is complete."
        remaining = next_course.lessons_total - next_course.lessons_done
        return f"Overall learning progress is {snapshot['learning']}%. Pick up {next_course.name} — {remaining} lessons left."

    if any(word in text for word in ("money", "financ", "budget", "spend")):
        return (
            f"Available balance is {_money(snapshot['balance'], currency)}. "
            f"Income {_money(snapshot['income'], currency)}, expenses {_money(snapshot['expenses'], currency)} and "
            f"savings {_money(snapshot['savings'], currency)} this period."
        )

    if "goal" in text:
        if not snapshot["goals"]:
            return "You have no goals yet — add one from Goals & habits."
        parts = [
            f"{goal.title}: {min(100, round((goal.current / goal.target) * 100))}%"
            for goal in snapshot["goals"]
        ]
        return " · ".join(parts)

    if any(word in text for word in ("health", "step", "sleep", "water")):
        health = snapshot["health"]
        if health is None:
            return "No health log for today yet."
        return (
            f"Today: {health.steps:,} steps, {round(health.sleep_minutes / 60, 1)}h sleep, "
            f"{round(health.water_ml / 1000, 2)}L water. Diet is {'on plan' if health.diet_ok else 'off plan'}."
        )

    if "note" in text:
        reviewed = sum(1 for note in snapshot["notes"] if note.reviewed)
        return f"Your knowledge base holds {len(snapshot['notes'])} notes, {len(snapshot['notes']) - reviewed} awaiting review."

    return (
        f"Here is your snapshot: {len(open_tasks)} open tasks, {snapshot['learning']}% learning progress, "
        f"balance {_money(snapshot['balance'], currency)}, and {len(snapshot['notes'])} notes saved."
    )


def _tool_definitions() -> list[dict]:
    return [
        {"type": "function", "function": {"name": "create_task", "description": "Create a new task", "parameters": {"type": "object", "properties": {"title": {"type": "string"}, "priority": {"type": "string", "enum": ["High", "Medium", "Low"]}, "due": {"type": "string"}}, "required": ["title"]}}},
        {"type": "function", "function": {"name": "create_transaction", "description": "Record an income, expense, or savings", "parameters": {"type": "object", "properties": {"label": {"type": "string"}, "amount": {"type": "number"}, "type": {"type": "string", "enum": ["income", "expense", "savings"]}}, "required": ["label", "amount", "type"]}}},
        {"type": "function", "function": {"name": "create_goal", "description": "Create a new goal", "parameters": {"type": "object", "properties": {"title": {"type": "string"}, "target": {"type": "number"}, "unit": {"type": "string"}}, "required": ["title", "target"]}}},
        {
            "type": "function",
            "function": {
                "name": "set_meal",
                "description": (
                    "Add a meal to, or change a meal in, the weekly food timetable. Use this for any "
                    "request to add, swap, replace or edit breakfast, lunch or supper on a day."
                ),
                "parameters": {
                    "type": "object",
                    "properties": {
                        "day": {"type": "string", "enum": DAYS, "description": "Day to change."},
                        "meal_type": {"type": "string", "enum": MEAL_TYPES},
                        "meal": {"type": "string", "description": "Meal or food name, e.g. Ugali."},
                        "cost": {
                            "type": "number",
                            "description": "Optional cost for the meal. Omit to use the saved item's price.",
                        },
                    },
                    "required": ["day", "meal_type", "meal"],
                },
            },
        },
        {
            "type": "function",
            "function": {
                "name": "clear_meal",
                "description": "Remove a breakfast, lunch or supper from the weekly food timetable.",
                "parameters": {
                    "type": "object",
                    "properties": {
                        "day": {"type": "string", "enum": DAYS},
                        "meal_type": {"type": "string", "enum": MEAL_TYPES},
                    },
                    "required": ["day", "meal_type"],
                },
            },
        },
    ]


def _run_tool(db: Session, user: User, name: str, arguments: dict, currency: str = "USD") -> str:
    """Execute one assistant tool call and return a short factual result."""
    if name == "create_task":
        task = Task(
            user_id=user.id,
            title=arguments["title"],
            priority=arguments.get("priority", "Medium"),
            due_time=arguments.get("due", "09:00"),
        )
        db.add(task)
        db.commit()
        return f"Created task: {task.title}"
    if name == "create_transaction":
        transaction = Transaction(
            user_id=user.id,
            label=arguments["label"],
            amount_minor=round(arguments["amount"] * 100),
            type=arguments["type"],
        )
        db.add(transaction)
        db.commit()
        return f"Recorded {arguments['type']}: {arguments['label']} {arguments['amount']}"
    if name == "create_goal":
        goal = Goal(
            user_id=user.id,
            title=arguments["title"],
            target=arguments["target"],
            unit=arguments.get("unit", ""),
        )
        db.add(goal)
        db.commit()
        return f"Created goal: {goal.title}"

    if name == "set_meal":
        day_index = _day_index(arguments.get("day", ""))
        if day_index is None:
            return "Could not change the meal: unknown day. Use Mon to Sun."
        meal_type = str(arguments.get("meal_type", "")).strip().lower()
        if meal_type not in MEAL_TYPES:
            return "Could not change the meal: use breakfast, lunch or supper."
        meal = str(arguments.get("meal", "")).strip()
        if not meal:
            return "Could not change the meal: a meal name is required."

        row = db.scalar(
            select(FoodTimetable).where(
                FoodTimetable.user_id == user.id,
                FoodTimetable.day_of_week == day_index,
                FoodTimetable.meal_type == meal_type,
            )
        )
        items = list(
            db.scalars(
                select(SavedItem).where(SavedItem.user_id == user.id, SavedItem.kind == "food")
            ).all()
        )
        match = next((item for item in items if item.name.strip().lower() == meal.lower()), None)

        cost_minor: int | None = None
        if arguments.get("cost") is not None:
            try:
                cost_minor = max(0, int(round(float(arguments["cost"]) * 100)))
            except (TypeError, ValueError):
                cost_minor = None
        if cost_minor is None and match is not None:
            cost_minor = match.price_minor

        if row is None:
            row = FoodTimetable(
                user_id=user.id,
                day_of_week=day_index,
                meal_type=meal_type,
                meal=meal,
                cost_minor=cost_minor or 0,
            )
            db.add(row)
        else:
            row.meal = meal
            row.eaten = False
            if cost_minor is not None:
                row.cost_minor = cost_minor
        db.commit()
        db.refresh(row)

        from app.api.budget import sync_food_allocation

        sync_food_allocation(db, user)
        return f"{DAYS[day_index]} {meal_type} set to {row.meal} ({_money(row.cost, currency)})."

    if name == "clear_meal":
        day_index = _day_index(arguments.get("day", ""))
        meal_type = str(arguments.get("meal_type", "")).strip().lower()
        if day_index is None or meal_type not in MEAL_TYPES:
            return "Could not remove the meal: use Mon to Sun and breakfast, lunch or supper."
        row = db.scalar(
            select(FoodTimetable).where(
                FoodTimetable.user_id == user.id,
                FoodTimetable.day_of_week == day_index,
                FoodTimetable.meal_type == meal_type,
            )
        )
        if row is None:
            return f"{DAYS[day_index]} {meal_type} is already empty."
        db.delete(row)
        db.commit()

        from app.api.budget import sync_food_allocation

        sync_food_allocation(db, user)
        return f"Removed {DAYS[day_index]} {meal_type}."

    return f"Unsupported assistant action: {name}"


def provider_answer(
    prompt: str,
    snapshot: dict,
    currency: str = "USD",
    db=None,
    user=None,
    mode: AssistantMode = "agentic",
) -> str | None:
    if settings.ai_provider == "rules" or not settings.ai_api_key:
        return None

    import httpx

    open_tasks = ", ".join(task.title for task in snapshot["open_tasks"][:5]) or "none"
    context = (
        f"Open tasks: {open_tasks}. Learning progress: {snapshot['learning']}%. "
        f"Balance: {_money(snapshot['balance'], currency)}. Notes: {len(snapshot['notes'])}."
    )
    if db is not None and user is not None:
        context = f"{context}\n{_meal_plan_context(db, user, currency)}"

    is_agentic = mode == "agentic"
    tools = _tool_definitions() if is_agentic else None

    messages = [
        {
            "role": "system",
            "content": (
                "You are the LifeOS personal assistant. "
                + (
                    "You can read and modify the user's data using the available tools. Use set_meal or clear_meal when the user asks to add, swap or remove a breakfast, lunch or supper in the weekly food timetable. "
                    if is_agentic
                    else "Answer based on the context provided. You do not have access to tools. "
                )
                + f"Use this context: {context}"
            ),
        },
        {"role": "user", "content": prompt},
    ]
    try:
        response = httpx.post(
            f"{settings.ai_base_url.rstrip('/')}/chat/completions",
            headers={"Authorization": f"Bearer {settings.ai_api_key}"},
            json={
                "model": settings.ai_model,
                "messages": messages,
                "tools": tools,
                "tool_choice": "auto" if is_agentic else "none",
                "temperature": 0.3,
            },
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        choices = data.get("choices") or []
        if not choices:
            raise AssistantProviderError("AI provider returned no response.")
        msg = choices[0]["message"]
        tool_calls = msg.get("tool_calls") or []
        if is_agentic and tool_calls and db is not None and user is not None:
            results = [
                _run_tool(
                    db,
                    user,
                    tool_call["function"]["name"],
                    json.loads(tool_call["function"].get("arguments", "{}")),
                    currency,
                )
                for tool_call in tool_calls
            ]
            # Ask model to summarize
            messages.append(msg)
            for tc, r in zip(tool_calls, results):
                messages.append({"role": "tool", "tool_call_id": tc["id"], "content": r})
            response2 = httpx.post(
                f"{settings.ai_base_url.rstrip('/')}/chat/completions",
                headers={"Authorization": f"Bearer {settings.ai_api_key}"},
                json={"model": settings.ai_model, "messages": messages, "temperature": 0.3},
                timeout=30,
            )
            response2.raise_for_status()
            choices2 = response2.json().get("choices") or []
            if choices2:
                return choices2[0]["message"]["content"].strip()
            return "\n".join(results)
        if msg.get("content"):
            return msg["content"].strip()
        raise AssistantProviderError("AI provider returned no message content.")
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise AssistantProviderError("AI provider request failed.") from exc


def answer_prompt(db: Session, user: User, prompt: str, currency: str = "USD", mode: AssistantMode = "agentic") -> str:
    snapshot = build_snapshot(db, user)
    return provider_answer(prompt, snapshot, currency, db=db, user=user, mode=mode) or rule_based_answer(prompt, snapshot, currency)


def _stream_tools() -> list[dict]:
    return _tool_definitions()


def _execute_stream_tool_calls(
    db: Session,
    user: User,
    tool_calls: list[dict],
    currency: str = "USD",
) -> list[dict[str, str]]:
    results = []
    for tool_call in tool_calls:
        function = tool_call["function"]
        content = _run_tool(
            db,
            user,
            function["name"],
            json.loads(function.get("arguments", "{}")),
            currency,
        )
        results.append({"tool_call_id": tool_call["id"], "content": content})
    return results


async def _stream_chat_completion(
    client,
    messages: list[dict],
    tools: list[dict] | None = None,
    tool_calls: dict[int, dict] | None = None,
):
    payload = {
        "model": settings.ai_model,
        "messages": messages,
        "temperature": 0.3,
        "stream": True,
    }
    if tools is not None:
        payload.update(tools=tools, tool_choice="auto")

    async with client.stream(
        "POST",
        f"{settings.ai_base_url.rstrip('/')}/chat/completions",
        headers={"Authorization": f"Bearer {settings.ai_api_key}"},
        json=payload,
    ) as response:
        response.raise_for_status()
        async for line in response.aiter_lines():
            if not line.startswith("data:"):
                continue
            data = line[5:].strip()
            if data == "[DONE]":
                break
            event = json.loads(data)
            if event.get("error"):
                raise AssistantProviderError("AI provider returned an error.")
            for choice in event.get("choices") or []:
                delta = choice.get("delta") or {}
                content = delta.get("content")
                if isinstance(content, str) and content:
                    yield content
                if tool_calls is None:
                    continue
                for partial in delta.get("tool_calls") or []:
                    index = partial.get("index")
                    if not isinstance(index, int):
                        continue
                    call = tool_calls.setdefault(
                        index,
                        {"id": "", "type": "function", "function": {"name": "", "arguments": ""}},
                    )
                    if partial.get("id"):
                        call["id"] = partial["id"]
                    function = partial.get("function") or {}
                    call["function"]["name"] += function.get("name", "")
                    call["function"]["arguments"] += function.get("arguments", "")


async def stream_answer(
    prompt: str,
    snapshot: dict,
    currency: str,
    history: list[dict[str, str]],
    db: Session,
    user: User,
    mode: AssistantMode = "agentic",
):
    if settings.ai_provider == "rules" or not settings.ai_api_key:
        answer = rule_based_answer(prompt, snapshot, currency)
        for start in range(0, len(answer), 24):
            yield answer[start : start + 24]
        return

    import httpx

    open_tasks = ", ".join(task.title for task in snapshot["open_tasks"][:5]) or "none"
    context = (
        f"Open tasks: {open_tasks}. Learning progress: {snapshot['learning']}%. "
        f"Balance: {_money(snapshot['balance'], currency)}. Notes: {len(snapshot['notes'])}."
    )
    context = f"{context}\n{_meal_plan_context(db, user, currency)}"

    is_agentic = mode == "agentic"

    messages = [
        {
            "role": "system",
            "content": (
                "You are the LifeOS personal assistant. Use this LifeOS context: "
                f"{context}\n"
                + (
                    "You can modify the user's data with the tools. Use set_meal or clear_meal when the "
                    "user asks to add, swap or remove a breakfast, lunch or supper in the weekly food "
                    "timetable. Prefer items from their saved food list and keep the existing cost unless "
                    "the user gives one."
                    if is_agentic
                    else "Answer based on the context provided. You do not have access to tools."
                ),
            ),
        },
        *history,
        {"role": "user", "content": prompt},
    ]
    tool_definitions = _stream_tools() if is_agentic else None
    tool_calls: dict[int, dict] = {}

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            async for chunk in _stream_chat_completion(
                client,
                messages,
                tools=tool_definitions,
                tool_calls=tool_calls if is_agentic else None,
            ):
                yield chunk

            if is_agentic and tool_calls:
                ordered_calls = [tool_calls[index] for index in sorted(tool_calls)]
                results = _execute_stream_tool_calls(db, user, ordered_calls, currency)
                messages.append(
                    {"role": "assistant", "content": None, "tool_calls": ordered_calls}
                )
                messages.extend(
                    {"role": "tool", **result}
                    for result in results
                )
                async for chunk in _stream_chat_completion(client, messages):
                    yield chunk
    except (httpx.HTTPError, ValueError, KeyError, IndexError, TypeError) as exc:
        raise AssistantProviderError("AI provider streaming request failed.") from exc
