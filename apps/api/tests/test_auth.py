"""Auth validation, password reset and JWT revocation tests."""
from app.core.security import hash_password, hash_recovery_code, verify_password


def test_register_returns_token_and_user(client):
    response = client.post("/api/auth/register", json={"name": "New User", "password": "password123"})
    assert response.status_code == 201
    body = response.json()
    assert body["access_token"]
    assert body["user"]["name"] == "New User"
    assert len(body["recovery_codes"]) == 8


def test_register_duplicate_name_conflicts(client):
    client.post("/api/auth/register", json={"name": "Dup", "password": "password123"})
    second = client.post("/api/auth/register", json={"name": "Dup", "password": "password123"})
    assert second.status_code == 409


def test_register_trims_name_and_login_accepts_surrounding_whitespace(client):
    registered = client.post("/api/auth/register", json={"name": "  Alice  ", "password": "password123"})
    assert registered.status_code == 201
    login = client.post("/api/auth/login", json={"name": " Alice ", "password": "password123"})
    assert login.status_code == 200


def test_login_wrong_password_401(client):
    client.post("/api/auth/register", json={"name": "Login", "password": "password123"})
    assert client.post("/api/auth/login", json={"name": "Login", "password": "wrong"}).status_code == 401


def test_login_success_returns_token(client):
    client.post("/api/auth/register", json={"name": "Ok", "password": "password123"})
    assert client.post("/api/auth/login", json={"name": "Ok", "password": "password123"}).status_code == 200


def test_me_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401


def test_me_with_token(client):
    token = client.post("/api/auth/register", json={"name": "Me", "password": "password123"}).json()["access_token"]
    response = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert response.status_code == 200
    assert response.json()["name"] == "Me"


def test_logout_revokes_existing_token(client):
    token = client.post("/api/auth/register", json={"name": "Logout", "password": "password123"}).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    assert client.post("/api/auth/logout", headers=headers).status_code == 204
    assert client.get("/api/auth/me", headers=headers).status_code == 401
    assert client.post("/api/auth/login", json={"name": "Logout", "password": "password123"}).status_code == 200


def test_reset_password_with_recovery_code(client):
    register = client.post("/api/auth/register", json={"name": "Reset", "password": "oldpassword"}).json()
    reset = client.post("/api/auth/reset-password", json={"name": "Reset", "recovery_code": register["recovery_codes"][0], "new_password": "newpassword"})
    assert reset.status_code == 204
    assert client.post("/api/auth/login", json={"name": "Reset", "password": "oldpassword"}).status_code == 401
    assert client.post("/api/auth/login", json={"name": "Reset", "password": "newpassword"}).status_code == 200


def test_reset_password_invalid_code_400(client):
    client.post("/api/auth/register", json={"name": "Bad", "password": "password123"})
    response = client.post("/api/auth/reset-password", json={"name": "Bad", "recovery_code": "0" * 32, "new_password": "newpassword"})
    assert response.status_code == 400
    assert "name" in response.json()["detail"]


def test_reset_password_malformed_code_422(client):
    client.post("/api/auth/register", json={"name": "Mal", "password": "password123"})
    assert client.post("/api/auth/reset-password", json={"name": "Mal", "recovery_code": "NOTREAL", "new_password": "newpassword"}).status_code == 422


def test_passwords_are_hashed(client, db_session):
    from app.models import User
    client.post("/api/auth/register", json={"name": "Hash", "password": "password123"})
    row = db_session.query(User).filter_by(name="Hash").one()
    assert row.hashed_password.startswith("$2b$")
    assert row.hashed_password != "password123"
    assert verify_password("password123", row.hashed_password)


def test_overlong_utf8_password_is_rejected(client):
    response = client.post("/api/auth/register", json={"name": "LongPass", "password": "é" * 40})
    assert response.status_code == 422


def test_password_helpers_do_not_truncate_long_passwords():
    long_password = "a" * 73
    try:
        hash_password(long_password)
    except ValueError:
        pass
    else:
        raise AssertionError("Expected overlong password to be rejected")
    assert not verify_password(long_password, "$2b$12$invalid")


def test_account_deletion_removes_assistant_and_saved_data(client, db_session):
    from app.models import AssistantMessage, SavedItem, User
    registration = client.post("/api/auth/register", json={"name": "DeleteMe", "password": "password123"}).json()
    user_id = registration["user"]["id"]
    user = db_session.get(User, user_id)
    db_session.add(AssistantMessage(user_id=user_id, role="user", content="private"))
    db_session.add(SavedItem(user_id=user_id, name="private item", price_minor=100))
    db_session.commit()
    response = client.delete("/api/auth/me", headers={"Authorization": f"Bearer {registration['access_token']}"})
    assert response.status_code == 204
    assert db_session.get(User, user_id) is None
    assert db_session.query(AssistantMessage).filter_by(user_id=user_id).count() == 0
    assert db_session.query(SavedItem).filter_by(user_id=user_id).count() == 0


def test_hash_recovery_code_normalizes():
    assert hash_recovery_code("abcd") == hash_recovery_code("AB-CD")
