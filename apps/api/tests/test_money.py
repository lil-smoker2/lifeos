"""Money workspace: the wallet is derived from transactions and envelopes spend against it."""
import pytest

ENVELOPE_KEYS = {"food", "rent", "transport", "bills", "other"}


def _snapshot(client, headers):
    response = client.get("/api/budget", headers=headers)
    assert response.status_code == 200, response.text
    return response.json()


def _envelopes(snapshot):
    return {envelope["key"]: envelope for envelope in snapshot["envelopes"]}


def test_wallet_matches_transactions_and_envelopes(client, auth_headers):
    snapshot = _snapshot(client, auth_headers)

    assert snapshot["wallet"] == snapshot["income"] - snapshot["expenses"] - snapshot["saved"]
    assert snapshot["wallet"] == 682.0
    assert set(_envelopes(snapshot)) == ENVELOPE_KEYS

    total_allocated = sum(envelope["allocated"] for envelope in snapshot["envelopes"])
    assert total_allocated + snapshot["savings_reserve"] + snapshot["discretionary"] == pytest.approx(
        snapshot["wallet"], abs=0.02
    )

    food = _envelopes(snapshot)["food"]
    assert food["spent"] == 124.0  # groceries 96 + campus dinner 28
    assert food["left"] == pytest.approx(food["allocated"] - 124.0, abs=0.02)
    assert food["transactions"] == 2
    assert _envelopes(snapshot)["rent"]["spent"] == 380.0
    assert _envelopes(snapshot)["other"]["spent"] == 74.0


def test_expense_category_moves_envelope_and_wallet(client, auth_headers):
    before = _snapshot(client, auth_headers)

    created = client.post(
        "/api/transactions",
        headers=auth_headers,
        json={
            "label": "KPLC token",
            "amount": 25.0,
            "type": "expense",
            "currency": "KES",
            "category": "bills",
        },
    )
    assert created.status_code == 201, created.text
    assert created.json()["category"] == "bills"

    after = _snapshot(client, auth_headers)
    assert after["wallet"] == before["wallet"] - 25.0
    assert _envelopes(after)["bills"]["spent"] == 25.0

    # Deleting the transaction puts the money straight back into the envelope.
    assert client.delete(f"/api/transactions/{created.json()['id']}", headers=auth_headers).status_code == 204
    restored = _snapshot(client, auth_headers)
    assert restored["wallet"] == before["wallet"]
    assert _envelopes(restored)["bills"]["spent"] == 0.0


def test_uncategorized_expense_is_reported_separately(client, auth_headers):
    before = _snapshot(client, auth_headers)
    assert before["uncategorized_spent"] == 0.0

    created = client.post(
        "/api/transactions",
        headers=auth_headers,
        json={"label": "Unlabelled", "amount": 10.0, "type": "expense", "currency": "KES"},
    )
    assert created.status_code == 201
    assert created.json()["category"] == ""

    after = _snapshot(client, auth_headers)
    assert after["uncategorized_spent"] == 10.0
    assert after["expenses"] == before["expenses"] + 10.0


def test_savings_and_income_ignore_category(client, auth_headers):
    created = client.post(
        "/api/transactions",
        headers=auth_headers,
        json={
            "label": "Extra transfer",
            "amount": 40.0,
            "type": "savings",
            "currency": "KES",
            "category": "food",
        },
    )
    assert created.status_code == 201
    assert created.json()["category"] == ""


def test_distribution_update_drives_allocations(client, auth_headers, db_session):
    # Food is funded first, so clear the food plan to test plain percentages.
    from app.models import FoodTimetable, SavedItem

    client.get("/api/budget", headers=auth_headers)
    db_session.query(FoodTimetable).delete()
    db_session.query(SavedItem).delete()
    db_session.commit()

    response = client.post(
        "/api/budget/distribution",
        headers=auth_headers,
        json={
            "food_pct": 25,
            "rent_pct": 25,
            "savings_pct": 10,
            "transport_pct": 10,
            "bills_pct": 10,
            "other_pct": 10,
        },
    )
    assert response.status_code == 200, response.text
    distribution = response.json()
    assert distribution["unallocated"] == 10

    snapshot = _snapshot(client, auth_headers)
    food = _envelopes(snapshot)["food"]
    assert food["pct"] == 25
    assert food["allocated"] == pytest.approx(snapshot["wallet"] * 0.25, abs=0.02)
    assert snapshot["distribution"]["unallocated"] == 10


def test_food_cannot_drop_below_priority_floor(client, auth_headers):
    response = client.post(
        "/api/budget/distribution",
        headers=auth_headers,
        json={
            "food_pct": 5,
            "rent_pct": 70,
            "savings_pct": 10,
            "transport_pct": 5,
            "bills_pct": 5,
            "other_pct": 5,
        },
    )
    assert response.status_code == 200
    snapshot = _snapshot(client, auth_headers)
    assert snapshot["distribution"]["food"] >= 15
    assert sum(
        snapshot["distribution"][key]
        for key in ("food", "rent", "transport", "bills", "other", "savings")
    ) <= 100


def test_invalid_category_is_rejected(client, auth_headers):
    response = client.post(
        "/api/transactions",
        headers=auth_headers,
        json={"label": "Bad", "amount": 3.0, "type": "expense", "category": "holidays"},
    )
    assert response.status_code == 422


def test_default_currency_is_kenyan_shilling(client, auth_headers):
    assert _snapshot(client, auth_headers)["currency"] == "KES"


def test_saved_items_keep_food_and_clothes_apart(client, auth_headers):
    food = client.post(
        "/api/budget/saved-items",
        headers=auth_headers,
        json={"name": "Chai", "price": 20.0, "unit": "cup", "quantity_per_week": 7, "kind": "food"},
    )
    assert food.status_code == 201, food.text

    clothes = client.post(
        "/api/budget/saved-items",
        headers=auth_headers,
        json={"name": "Jacket", "price": 2500.0, "unit": "piece", "quantity_per_week": 1, "kind": "clothes"},
    )
    assert clothes.status_code == 201
    assert clothes.json()["kind"] == "clothes"

    food_items = client.get("/api/budget/saved-items?kind=food", headers=auth_headers).json()
    assert food_items
    assert {item["kind"] for item in food_items} == {"food"}
    food_names = {item["name"] for item in food_items}
    assert "Chai" in food_names
    assert "Jacket" not in food_names

    all_items = client.get("/api/budget/saved-items", headers=auth_headers).json()
    assert "Jacket" in {item["name"] for item in all_items}

    invalid = client.post(
        "/api/budget/saved-items",
        headers=auth_headers,
        json={"name": "Lamp", "price": 10.0, "kind": "toys"},
    )
    assert invalid.status_code == 422


def test_timetable_uses_saved_food_items_and_their_prices(client, auth_headers):
    created = client.post(
        "/api/budget/saved-items",
        headers=auth_headers,
        json={"name": "Chapati", "price": 35.0, "unit": "piece", "quantity_per_week": 1, "kind": "food"},
    )
    assert created.status_code == 201

    response = client.post("/api/budget/timetable/regenerate", headers=auth_headers)
    assert response.status_code == 200, response.text
    timetable = response.json()["timetable"]

    assert len(timetable) == 21
    meals = {entry["meal"] for entry in timetable}
    # Clothes never end up on the menu.
    assert "T-shirt" not in meals
    assert "Jeans" not in meals
    # Each meal carries its item's own price, so costs are not uniform.
    costs = {entry["cost"] for entry in timetable}
    assert len(costs) > 1
    chapati = [entry for entry in timetable if entry["meal"] == "Chapati"]
    assert chapati
    assert {entry["cost"] for entry in chapati} == {35.0}


def test_timetable_is_empty_without_food_items(auth_headers, client, db_session):
    from app.models import FoodTimetable, SavedItem

    client.get("/api/budget", headers=auth_headers)
    db_session.query(SavedItem).delete()
    db_session.query(FoodTimetable).delete()
    db_session.commit()

    response = client.get("/api/budget", headers=auth_headers)
    assert response.status_code == 200
    assert response.json()["timetable"] == []
