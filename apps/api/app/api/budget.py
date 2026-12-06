import json
import math
import os
from datetime import UTC, date, datetime
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import get_current_user
from app.models import Budget, BudgetItem, FoodTimetable, SavedItem, Transaction, User
from app.services.seed import ensure_user_seed

settings = get_settings()

# Path to the data folder at the project root (four levels up from apps/api/app/api/)
DATA_FOLDER = os.path.join(os.path.dirname(__file__), "..", "..", "..", "..", "user data")

EXCLUDED_FILES = {"api keys and secret keys.txt"}

router = APIRouter(prefix="/budget", tags=["budget"])

MIN_FOOD_PCT = 15

# Spending envelopes funded from the wallet. Savings is tracked separately as a
# reserve, and whatever is left over is unallocated.
ENVELOPE_KEYS = ["food", "rent", "transport", "bills", "other"]
ENVELOPE_LABELS = {
    "food": "Food",
    "rent": "Rent",
    "transport": "Transport",
    "bills": "Bills",
    "other": "Other",
}

DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]


def _major(minor: int) -> float:
    return round(minor / 100, 2)


def _minor(amount: float) -> int:
    return int(round(amount * 100))


class BudgetOut(BaseModel):
    id: str
    wallet: float
    currency: str
    food_pct: int
    rent_pct: int
    transport_pct: int
    bills_pct: int
    other_pct: int
    savings_pct: int
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class WalletAction(BaseModel):
    action: Literal["add", "set", "clear"]
    amount: float | None = Field(default=None, ge=0)
    label: str | None = Field(default=None, max_length=255)


class WalletActionResult(BaseModel):
    wallet: float
    adjustment: float


class CurrencySet(BaseModel):
    currency: str = Field(pattern="^[A-Z]{3}$")


class DistributionSet(BaseModel):
    food_pct: int = Field(ge=0, le=100)
    rent_pct: int = Field(ge=0, le=100)
    savings_pct: int = Field(ge=0, le=100)
    transport_pct: int = Field(default=0, ge=0, le=100)
    bills_pct: int = Field(default=0, ge=0, le=100)
    other_pct: int = Field(default=0, ge=0, le=100)


class BudgetItemOut(BaseModel):
    id: str
    name: str
    price: float
    affordable: bool

    model_config = ConfigDict(from_attributes=True)


class BudgetItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    price: float = Field(ge=0)


class FoodTimetableOut(BaseModel):
    id: str
    day_of_week: int
    day: str
    meal_type: str = "breakfast"
    meal: str
    cost: float
    eaten: bool = False

    model_config = ConfigDict(from_attributes=True)


class AIGenerateResponse(BaseModel):
    timetable: list[FoodTimetableOut]
    recommended_wallet: float


class SavedItemOut(BaseModel):
    id: str
    name: str
    price: float
    unit: str
    quantity_per_week: float
    weekly_cost: float
    kind: str = "food"
    meal_slot: str = "any"

    model_config = ConfigDict(from_attributes=True)


class SavedItemCreate(BaseModel):
    name: str = Field(min_length=1, max_length=255)
    price: float = Field(ge=0)
    unit: str = Field(default="piece", max_length=32)
    quantity_per_week: float = Field(default=1.0, ge=0)
    kind: str = Field(default="food", pattern="^(food|clothes)$")
    meal_slot: str = Field(default="any", pattern="^(breakfast|lunch|supper|any)$")


class SavedItemUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=255)
    price: float | None = Field(default=None, ge=0)
    unit: str | None = Field(default=None, max_length=32)
    quantity_per_week: float | None = Field(default=None, ge=0)
    meal_slot: str | None = Field(default=None, pattern="^(breakfast|lunch|supper|any)$")


class EnvelopeOut(BaseModel):
    key: str
    label: str
    pct: int
    allocated: float
    spent: float
    left: float
    transactions: int


class BudgetSnapshot(BaseModel):
    wallet: float
    currency: str
    distribution: dict[str, int]
    income: float
    expenses: float
    saved: float
    essentials: float
    discretionary: float
    food_required: float
    food_shortfall: float
    envelopes: list[EnvelopeOut]
    uncategorized_spent: float
    savings_reserve: float
    savings_recorded: float
    items: list[BudgetItemOut]
    timetable: list[FoodTimetableOut]


def get_or_create_budget(db: Session, user: User) -> Budget:
    row = db.scalar(select(Budget).where(Budget.user_id == user.id))
    if row is None:
        row = Budget(user_id=user.id)
        db.add(row)
        db.commit()
        db.refresh(row)
    return row


def normalize_distribution(
    food: int,
    rent: int,
    transport: int = 0,
    bills: int = 0,
    other: int = 0,
    savings: int = 0,
) -> dict[str, int]:
    """Clamp the allocation to a valid 0-100 split, keeping Food as the priority."""
    values = {
        "food": max(0, min(100, food)),
        "rent": max(0, min(100, rent)),
        "transport": max(0, min(100, transport)),
        "bills": max(0, min(100, bills)),
        "other": max(0, min(100, other)),
        "savings": max(0, min(100, savings)),
    }
    values["food"] = max(values["food"], MIN_FOOD_PCT)

    if sum(values.values()) > 100:
        # Keep food; scale every other envelope into what is left.
        remaining = 100 - values["food"]
        rest = {key: value for key, value in values.items() if key != "food"}
        rest_total = sum(rest.values())
        if rest_total > 0:
            scale = remaining / rest_total
            for key, value in rest.items():
                values[key] = int(value * scale)
        values["savings"] = max(
            0,
            100
            - values["food"]
            - values["rent"]
            - values["transport"]
            - values["bills"]
            - values["other"],
        )
    return values


def apply_food_priority(
    values: dict[str, int],
    wallet_minor: int,
    food_required_minor: int,
) -> dict[str, int]:
    """Food is funded first: it may never fall below the week's food cost.

    If the requested food share cannot cover a week of eating, food is raised to
    the share that does and every other envelope is scaled into what is left.
    """
    if wallet_minor <= 0 or food_required_minor <= 0:
        return values
    floor_pct = min(100, math.ceil(food_required_minor * 100 / wallet_minor))
    if values["food"] >= floor_pct:
        return values
    return normalize_distribution(
        floor_pct,
        values["rent"],
        values["transport"],
        values["bills"],
        values["other"],
        values["savings"],
    )


def distribution_for(
    budget: Budget,
    wallet_minor: int = 0,
    food_required_minor: int = 0,
) -> dict[str, int]:
    """Allocation in percent, including the unallocated remainder."""
    values = normalize_distribution(
        budget.food_pct,
        budget.rent_pct,
        budget.transport_pct,
        budget.bills_pct,
        budget.other_pct,
        budget.savings_pct,
    )
    values = apply_food_priority(values, wallet_minor, food_required_minor)
    values["unallocated"] = max(0, 100 - sum(values.values()))
    return values


MEAL_TYPES = ["breakfast", "lunch", "supper"]


def food_catalogue(db: Session, user: User) -> list[SavedItem]:
    return list(
        db.scalars(
            select(SavedItem)
            .where(SavedItem.user_id == user.id, SavedItem.kind == "food")
            .order_by(SavedItem.created_at)
        ).all()
    )


def weekly_food_need_minor(
    db: Session,
    user: User,
    timetable: list[FoodTimetable] | None = None,
) -> int:
    """What a week of eating costs, used to fund Food before anything else."""
    items = food_catalogue(db, user)
    estimate = int(round(sum(item.price_minor * (item.quantity_per_week or 0) for item in items)))
    if estimate > 0:
        return estimate
    rows = timetable
    if rows is None:
        rows = list(
            db.scalars(select(FoodTimetable).where(FoodTimetable.user_id == user.id)).all()
        )
    return sum(row.cost_minor for row in rows)


def items_for_meal(items: list[SavedItem], meal_type: str) -> list[SavedItem]:
    """Food saved for this meal, plus anything marked as suitable for any meal."""
    matching = [item for item in items if item.meal_slot == meal_type]
    flexible = [item for item in items if item.meal_slot == "any"]
    return matching + flexible


def build_timetable(
    db: Session,
    user: User,
    ai_plan: list[dict] | None = None,
) -> list[FoodTimetable]:
    """Build the week's meals from saved food items, each at that item's price.

    The planner (AI or the rotation below) may only choose items that are
    allowed in the slot, and the price always comes from the saved item, never
    from the planner. Unknown or misplaced picks fall back to the rotation.
    """
    db.execute(delete(FoodTimetable).where(FoodTimetable.user_id == user.id))
    items = food_catalogue(db, user)
    if not items and not ai_plan:
        return []

    slots = {meal_type: items_for_meal(items, meal_type) for meal_type in MEAL_TYPES}

    plans_by_day: dict[str, dict] = {}
    if ai_plan:
        for entry in ai_plan:
            key = str(entry.get("day", "")).strip().lower()[:3]
            if key in {day.lower()[:3] for day in DAYS}:
                plans_by_day[key] = entry

    rows: list[FoodTimetable] = []
    for day_index in range(len(DAYS)):
        plan = plans_by_day.get(DAYS[day_index].lower()[:3])
        if plan is None and ai_plan and day_index < len(ai_plan):
            plan = ai_plan[day_index]
        for slot, meal_type in enumerate(MEAL_TYPES):
            candidates = slots[meal_type]
            if not candidates:
                continue

            chosen: SavedItem | None = None
            if plan:
                requested = str(plan.get(meal_type, "")).strip().lower()
                if requested:
                    chosen = next(
                        (
                            item
                            for item in candidates
                            if item.name.strip().lower() == requested
                        ),
                        None,
                    )
            if chosen is None:
                chosen = candidates[(day_index + slot) % len(candidates)]

            rows.append(
                FoodTimetable(
                    user_id=user.id,
                    day_of_week=day_index,
                    meal_type=meal_type,
                    meal=chosen.name,
                    cost_minor=chosen.price_minor,
                )
            )
    db.add_all(rows)
    return rows


def _food_items_context(food_items: list, currency: str) -> str:
    if not food_items:
        return "No saved food items. Do not invent any; return an empty meals list."
    lines = ["Saved food items — exact name | allowed meal | price:"]
    for item in food_items:
        slot = "any meal" if item.meal_slot == "any" else item.meal_slot
        lines.append(f"- {item.name} | {slot} | {currency} {item.price:.2f}/{item.unit}")
    return "\n".join(lines)


def _data_folder_context() -> str:
    """Read non-API-key files from the data folder and return their content as context."""
    if not os.path.isdir(DATA_FOLDER):
        return ""

    parts: list[str] = []
    try:
        for filename in sorted(os.listdir(DATA_FOLDER)):
            if filename in EXCLUDED_FILES:
                continue
            filepath = os.path.join(DATA_FOLDER, filename)
            if not os.path.isfile(filepath):
                continue
            if not filename.lower().endswith((".txt", ".md", ".csv")):
                continue
            try:
                with open(filepath, "r", encoding="utf-8") as f:
                    content = f.read().strip()
                if content:
                    parts.append(f"--- {filename} ---\n{content}")
            except Exception:
                continue
    except Exception:
        pass

    if not parts:
        return ""
    return "\n\n".join(parts)


def ai_generate_weekly_meals(
    food_budget_minor: int,
    currency: str,
    food_items: list,
) -> tuple[list[dict], float]:
    """Ask the AI to plan breakfast, lunch and supper for the week.

    Primary source: the user's food-prices file from the data folder.
    Saved items act as a price reference if present; the AI may also use
    items from the data file that have not yet been saved.
    """
    if settings.ai_provider == "rules" or not settings.ai_api_key:
        return [], round(food_budget_minor / 100, 2)

    import httpx

    weekly_budget = round(food_budget_minor / 100, 2)
    daily_budget  = round(weekly_budget / 7, 2)

    # Saved items — optional price reference
    if food_items:
        items_lines = ["Saved items (name | allowed slot | price):"]
        for item in food_items:
            slot = "any meal" if item.meal_slot == "any" else item.meal_slot
            items_lines.append(f"  - {item.name} | {slot} | {currency} {item.price:.2f}/{item.unit}")
        items_section = "\n".join(items_lines)
    else:
        items_section = "No saved items yet."

    # Data-folder context (food prices and eating habits file)
    data_folder_context = _data_folder_context()
    data_section = (
        "\n\n=== USER'S REAL FOOD DATA ===\n"
        f"{data_folder_context}\n"
        "Use these prices and eating habits as the primary guide."
    ) if data_folder_context else ""

    prompt = (
        f"You are a meal planner for a Kenyan student.\n\n"
        f"{items_section}{data_section}\n\n"
        f"Weekly food budget: {currency} {weekly_budget:.2f} "
        f"(about {currency} {daily_budget:.2f}/day).\n\n"
        "Plan breakfast, lunch and supper for Monday through Sunday.\n\n"
        "Rules:\n"
        "- Base meals on the user's real eating habits from the data above.\n"
        "- Prefer items that appear in the saved list; if the list is empty use "
        "items from the food data file.\n"
        "- Keep the total week cost within the budget.\n"
        "- Vary meals across the week — no identical day.\n"
        "- Meal names must be short (max 5 words).\n\n"
        "Return ONLY valid JSON in this exact shape (no extra keys, no markdown):\n"
        '{\n'
        '  "meals": [\n'
        '    {"day": "Mon", "breakfast": "Chai na maandazi", "lunch": "Rice na beans", "supper": "Ugali na sukuma"},\n'
        '    {"day": "Tue", "breakfast": "Uji", "lunch": "Indomie na mayai", "supper": "Ugali na omena"}\n'
        '  ]\n'
        "}\n"
        "Return all 7 days in order Monday to Sunday."
    )

    try:
        response = httpx.post(
            f"{settings.ai_base_url.rstrip('/')}/chat/completions",
            headers={
                "Authorization": f"Bearer {settings.ai_api_key}",
                "Content-Type": "application/json",
            },
            json={
                "model": settings.ai_model,
                "messages": [
                    {"role": "system", "content": "You are a meal planner that returns only valid JSON."},
                    {"role": "user", "content": prompt},
                ],
                "temperature": 0.4,
            },
            timeout=30,
        )
        response.raise_for_status()
        data = response.json()
        content = (data.get("choices") or [{}])[0].get("message", {}).get("content", "").strip()
        if "```json" in content:
            content = content.split("```json")[1].split("```")[0].strip()
        elif "```" in content:
            content = content.split("```")[1].split("```")[0].strip()
        result = json.loads(content)
        recommended_wallet = float(result.get("recommended_wallet", weekly_budget))
        meals = result.get("meals", [])
        cleaned: list[dict] = []
        for entry in meals:
            if not isinstance(entry, dict):
                continue
            row = {"day": str(entry.get("day", "")).strip()}
            for meal_type in MEAL_TYPES:
                value = entry.get(meal_type)
                if isinstance(value, str) and value.strip():
                    row[meal_type] = value.strip()
            cleaned.append(row)
        return cleaned, recommended_wallet
    except Exception:
        return [], round(food_budget_minor / 100, 2)


@router.get("", response_model=BudgetSnapshot)
def get_budget(user: User = Depends(get_current_user), db: Session = Depends(get_db)) -> BudgetSnapshot:
    ensure_user_seed(db, user)
    budget = get_or_create_budget(db, user)

    # Wallet is derived from finance transactions so finance and budget stay linked:
    # income adds; expenses and savings transfers deduct.
    rows = db.scalars(select(Transaction).where(Transaction.user_id == user.id)).all()
    income_minor = sum(r.amount_minor for r in rows if r.type == "income")
    expense_minor = sum(r.amount_minor for r in rows if r.type == "expense")
    savings_minor = sum(r.amount_minor for r in rows if r.type == "savings")
    wallet = income_minor - expense_minor - savings_minor
    # Keep stored wallet in sync for any code that reads it directly.
    budget.wallet_amount_minor = wallet

    spent_by_key = {key: 0 for key in ENVELOPE_KEYS}
    count_by_key = {key: 0 for key in ENVELOPE_KEYS}
    uncategorized_minor = 0
    for row in rows:
        if row.type != "expense":
            continue
        key = (row.category or "").lower()
        if key in spent_by_key:
            spent_by_key[key] += row.amount_minor
            count_by_key[key] += 1
        else:
            uncategorized_minor += row.amount_minor

    items = list(
        db.scalars(select(BudgetItem).where(BudgetItem.user_id == user.id)).all()
    )
    timetable = list(
        db.scalars(
            select(FoodTimetable)
            .where(FoodTimetable.user_id == user.id)
            .order_by(FoodTimetable.day_of_week)
        ).all()
    )
    if not timetable:
        timetable = build_timetable(db, user)

    # Food is funded before anything else, so the week's food cost is known
    # before the envelope split is finalised.
    food_required_minor = weekly_food_need_minor(db, user, timetable)
    distribution = distribution_for(budget, wallet, food_required_minor)

    envelopes: list[EnvelopeOut] = []
    allocated_minor = 0
    food_allocated_minor = 0
    for key in ENVELOPE_KEYS:
        allocated = wallet * distribution[key] // 100
        allocated_minor += allocated
        if key == "food":
            food_allocated_minor = allocated
        envelopes.append(
            EnvelopeOut(
                key=key,
                label=ENVELOPE_LABELS[key],
                pct=distribution[key],
                allocated=_major(allocated),
                spent=_major(spent_by_key[key]),
                left=_major(allocated - spent_by_key[key]),
                transactions=count_by_key[key],
            )
        )

    reserve_minor = wallet * distribution["savings"] // 100
    essentials = allocated_minor + reserve_minor
    discretionary = wallet - essentials
    food_shortfall_minor = max(0, food_required_minor - food_allocated_minor)

    for item in items:
        item.affordable = item.price_minor <= discretionary
    db.commit()
    return BudgetSnapshot(
        wallet=_major(wallet),
        currency=budget.currency,
        distribution=distribution,
        income=_major(income_minor),
        expenses=_major(expense_minor),
        saved=_major(savings_minor),
        essentials=_major(essentials),
        discretionary=_major(discretionary),
        food_required=_major(food_required_minor),
        food_shortfall=_major(food_shortfall_minor),
        envelopes=envelopes,
        uncategorized_spent=_major(uncategorized_minor),
        savings_reserve=_major(reserve_minor),
        savings_recorded=_major(savings_minor),
        items=[BudgetItemOut.model_validate(item) for item in items],
        timetable=[FoodTimetableOut.model_validate(t) for t in timetable],
    )


@router.post("/wallet", response_model=WalletActionResult)
def wallet_action(
    payload: WalletAction,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WalletActionResult:
    """Add money, set the balance, or clear it.

    The wallet is derived from transactions, so every action records the
    matching income or adjustment entry instead of overwriting a number.
    """
    ensure_user_seed(db, user)
    budget = get_or_create_budget(db, user)

    rows = db.scalars(select(Transaction).where(Transaction.user_id == user.id)).all()
    wallet = (
        sum(r.amount_minor for r in rows if r.type == "income")
        - sum(r.amount_minor for r in rows if r.type == "expense")
        - sum(r.amount_minor for r in rows if r.type == "savings")
    )

    today = date.today()
    custom_label = (payload.label or "").strip()

    if payload.action == "add":
        if payload.amount is None or payload.amount <= 0:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter an amount above zero")
        delta = _minor(payload.amount)
        row = Transaction(
            user_id=user.id,
            label=custom_label or "Wallet top-up",
            amount_minor=delta,
            currency=budget.currency,
            type="income",
            category="",
            occurred_on=today,
        )
        db.add(row)
        db.commit()
        return WalletActionResult(wallet=_major(wallet + delta), adjustment=_major(delta))

    if payload.action == "set":
        if payload.amount is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Enter the new balance")
        target = _minor(payload.amount)
    else:
        target = 0

    delta = target - wallet
    if delta == 0:
        return WalletActionResult(wallet=_major(wallet), adjustment=0.0)

    if delta > 0:
        row = Transaction(
            user_id=user.id,
            label=custom_label or "Balance adjustment",
            amount_minor=delta,
            currency=budget.currency,
            type="income",
            category="",
            occurred_on=today,
        )
    else:
        row = Transaction(
            user_id=user.id,
            label=custom_label or ("Balance cleared" if payload.action == "clear" else "Balance adjustment"),
            amount_minor=-delta,
            currency=budget.currency,
            type="expense",
            category="",
            occurred_on=today,
        )
    db.add(row)
    db.commit()
    return WalletActionResult(wallet=_major(wallet + delta), adjustment=_major(delta))


@router.post("/currency", response_model=BudgetOut)
def set_currency(
    payload: CurrencySet,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Budget:
    ensure_user_seed(db, user)
    budget = get_or_create_budget(db, user)
    budget.currency = payload.currency
    budget.updated_at = datetime.now(UTC)
    db.commit()
    db.refresh(budget)
    return budget


@router.post("/distribution", response_model=dict[str, int])
def set_distribution(
    payload: DistributionSet,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    ensure_user_seed(db, user)
    budget = get_or_create_budget(db, user)

    rows = db.scalars(select(Transaction).where(Transaction.user_id == user.id)).all()
    wallet = (
        sum(r.amount_minor for r in rows if r.type == "income")
        - sum(r.amount_minor for r in rows if r.type == "expense")
        - sum(r.amount_minor for r in rows if r.type == "savings")
    )
    timetable = list(
        db.scalars(
            select(FoodTimetable)
            .where(FoodTimetable.user_id == user.id)
            .order_by(FoodTimetable.day_of_week)
        ).all()
    )
    food_required_minor = weekly_food_need_minor(db, user, timetable)

    distribution = normalize_distribution(
        payload.food_pct,
        payload.rent_pct,
        payload.transport_pct,
        payload.bills_pct,
        payload.other_pct,
        payload.savings_pct,
    )
    distribution = apply_food_priority(distribution, wallet, food_required_minor)
    budget.food_pct = distribution["food"]
    budget.rent_pct = distribution["rent"]
    budget.transport_pct = distribution["transport"]
    budget.bills_pct = distribution["bills"]
    budget.other_pct = distribution["other"]
    budget.savings_pct = distribution["savings"]
    budget.updated_at = datetime.now(UTC)
    build_timetable(db, user)
    db.commit()
    return {**distribution, "unallocated": max(0, 100 - sum(distribution.values()))}


@router.post("/items", response_model=BudgetItemOut, status_code=status.HTTP_201_CREATED)
def add_item(
    payload: BudgetItemCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BudgetItem:
    ensure_user_seed(db, user)
    budget = get_or_create_budget(db, user)

    rows = db.scalars(select(Transaction).where(Transaction.user_id == user.id)).all()
    wallet = (
        sum(r.amount_minor for r in rows if r.type == "income")
        - sum(r.amount_minor for r in rows if r.type == "expense")
        - sum(r.amount_minor for r in rows if r.type == "savings")
    )
    timetable = list(
        db.scalars(
            select(FoodTimetable)
            .where(FoodTimetable.user_id == user.id)
            .order_by(FoodTimetable.day_of_week)
        ).all()
    )
    distribution = distribution_for(budget, wallet, weekly_food_need_minor(db, user, timetable))
    allocated = sum(wallet * distribution[key] // 100 for key in ENVELOPE_KEYS)
    reserve = wallet * distribution["savings"] // 100
    discretionary = wallet - allocated - reserve
    item = BudgetItem(
        user_id=user.id,
        name=payload.name.strip(),
        price_minor=_minor(payload.price),
        affordable=_minor(payload.price) <= discretionary,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_item(
    item_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    ensure_user_seed(db, user)
    item = db.scalar(select(BudgetItem).where(BudgetItem.id == item_id, BudgetItem.user_id == user.id))
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")
    db.delete(item)
    db.commit()


@router.post("/timetable/regenerate", response_model=AIGenerateResponse)
def regenerate_timetable(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIGenerateResponse:
    return ai_generate_timetable(user=user, db=db)


@router.post("/timetable/ai-generate", response_model=AIGenerateResponse)
def ai_generate_timetable(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AIGenerateResponse:
    """Let the AI place saved food items into every breakfast, lunch and supper of the week."""
    ensure_user_seed(db, user)
    budget = get_or_create_budget(db, user)
    distribution = distribution_for(budget)
    food_budget_minor = int(budget.wallet_amount_minor * distribution["food"] / 100)

    food_items = food_catalogue(db, user)
    if food_items:
        ai_plan, recommended_wallet = ai_generate_weekly_meals(food_budget_minor, budget.currency, food_items)
    else:
        ai_plan, recommended_wallet = [], round(food_budget_minor / 100, 2)

    rows = build_timetable(db, user, ai_plan or None)
    db.commit()
    return AIGenerateResponse(
        timetable=[FoodTimetableOut.model_validate(row) for row in rows],
        recommended_wallet=recommended_wallet,
    )


@router.post("/timetable/{entry_id}/eat", response_model=FoodTimetableOut)
def eat_timetable_entry(
    entry_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodTimetable:
    """Mark a planned meal as eaten. The wallet stays derived from transactions."""
    ensure_user_seed(db, user)
    row = db.scalar(select(FoodTimetable).where(FoodTimetable.id == entry_id, FoodTimetable.user_id == user.id))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Timetable entry not found")
    if row.eaten:
        return FoodTimetableOut.model_validate(row)

    row.eaten = True
    db.add(row)
    db.commit()
    db.refresh(row)
    return FoodTimetableOut.model_validate(row)


@router.get("/saved-items", response_model=list[SavedItemOut])
def list_saved_items(
    kind: str | None = Query(default=None, pattern="^(food|clothes)$"),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list:
    ensure_user_seed(db, user)
    statement = (
        select(SavedItem)
        .where(SavedItem.user_id == user.id)
        .order_by(SavedItem.created_at)
    )
    if kind:
        statement = statement.where(SavedItem.kind == kind)
    return list(db.scalars(statement).all())


@router.post("/saved-items", response_model=SavedItemOut, status_code=status.HTTP_201_CREATED)
def add_saved_item(
    payload: SavedItemCreate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedItem:
    ensure_user_seed(db, user)
    item = SavedItem(
        user_id=user.id,
        name=payload.name.strip(),
        price_minor=_minor(payload.price),
        unit=payload.unit.strip() or "piece",
        quantity_per_week=payload.quantity_per_week,
        kind=payload.kind,
        meal_slot=payload.meal_slot if payload.kind == "food" else "any",
    )
    db.add(item)
    db.flush()
    if item.kind == "food":
        # Saving a food item immediately rebuilds the week's menu from it.
        build_timetable(db, user)
    db.commit()
    db.refresh(item)
    return item


@router.patch("/saved-items/{item_id}", response_model=SavedItemOut)
def update_saved_item(
    item_id: str,
    payload: SavedItemUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SavedItem:
    ensure_user_seed(db, user)
    item = db.scalar(select(SavedItem).where(SavedItem.id == item_id, SavedItem.user_id == user.id))
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved item not found")

    if payload.name is not None and payload.name.strip():
        item.name = payload.name.strip()
    if payload.price is not None:
        item.price_minor = _minor(payload.price)
    if payload.unit is not None and payload.unit.strip():
        item.unit = payload.unit.strip()
    if payload.quantity_per_week is not None:
        item.quantity_per_week = payload.quantity_per_week
    if item.kind == "food" and payload.meal_slot is not None:
        item.meal_slot = payload.meal_slot
    if item.kind != "food":
        item.meal_slot = "any"

    db.flush()
    if item.kind == "food":
        # Prices and meal slots both change the generated week.
        build_timetable(db, user)
    db.commit()
    db.refresh(item)
    return item


@router.delete("/saved-items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_item(
    item_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> None:
    ensure_user_seed(db, user)
    item = db.scalar(select(SavedItem).where(SavedItem.id == item_id, SavedItem.user_id == user.id))
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Saved item not found")
    was_food = item.kind == "food"
    db.delete(item)
    db.flush()
    if was_food:
        build_timetable(db, user)
    db.commit()


def sync_food_allocation(db: Session, user: User) -> None:
    """Reverse-compute Food % from the planned week so meals and the wallet stay linked.

    Shared by the manual timetable editor and the assistant's meal tools.
    """
    budget = get_or_create_budget(db, user)
    if budget.wallet_amount_minor <= 0:
        return
    rows = db.scalars(select(FoodTimetable).where(FoodTimetable.user_id == user.id)).all()
    total_food_minor = sum(row.cost_minor for row in rows)
    distribution = distribution_for(budget)
    others = (
        distribution["rent"]
        + distribution["transport"]
        + distribution["bills"]
        + distribution["other"]
        + distribution["savings"]
    )
    food_pct = round(total_food_minor / budget.wallet_amount_minor * 100)
    budget.food_pct = max(MIN_FOOD_PCT, min(food_pct, max(MIN_FOOD_PCT, 100 - others)))
    budget.updated_at = datetime.now(UTC)
    db.commit()


class TimetableUpdate(BaseModel):
    meal: str | None = None
    cost: float | None = Field(default=None, ge=0)


@router.patch("/timetable/{entry_id}", response_model=FoodTimetableOut)
def update_timetable_entry(
    entry_id: str,
    payload: TimetableUpdate,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> FoodTimetable:
    ensure_user_seed(db, user)
    from app.models import FoodTimetable
    row = db.scalar(select(FoodTimetable).where(FoodTimetable.id == entry_id, FoodTimetable.user_id == user.id))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Timetable entry not found")
    if payload.meal is not None:
        row.meal = payload.meal.strip()
    if payload.cost is not None:
        row.cost_minor = _minor(payload.cost)
    db.commit()
    db.refresh(row)
    sync_food_allocation(db, user)
    return row
