def test_health_check(client):
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["service"] == "LUXORA API"
    assert "integrations" in body


def test_register_verify_login_refresh_logout(client):
    reg = client.post("/api/v1/auth/register", json={
        "email": "claire@luxora-test.com",
        "password": "StrongPassword!123",
        "full_name": "Claire Laurent",
    })
    assert reg.status_code == 201, reg.text
    data = reg.json()
    assert data["user"]["email"] == "claire@luxora-test.com"
    assert data["user"]["points_balance"] == 100
    token = data["access_token"]
    refresh = data["refresh_token"]
    verify_tok = data["dev_verification_token"]

    # Verify email
    v_res = client.post("/api/v1/auth/verify-email", json={"token": verify_tok})
    assert v_res.status_code == 200

    # Protected /me
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["is_verified"] is True

    # Refresh token rotation
    rf = client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
    assert rf.status_code == 200
    assert rf.json()["access_token"] != ""

    # Logout revokes refresh token
    lo = client.post("/api/v1/auth/logout", json={"refresh_token": rf.json()["refresh_token"]})
    assert lo.status_code == 200


def test_duplicate_email_rejected(client):
    res = client.post("/api/v1/auth/register", json={
        "email": "ananya@luxora.fashion",
        "password": "StrongPassword!123",
        "full_name": "Duplicate User",
    })
    assert res.status_code == 409


def test_forgot_and_reset_password(client):
    fp = client.post("/api/v1/auth/forgot-password", json={"email": "claire@luxora-test.com"})
    assert fp.status_code == 200
    tok = fp.json()["dev_reset_token"]
    assert tok
    rp = client.post("/api/v1/auth/reset-password", json={"token": tok, "new_password": "NewStrongPassword!9"})
    assert rp.status_code == 200
    login = client.post("/api/v1/auth/login", json={"email": "claire@luxora-test.com", "password": "NewStrongPassword!9"})
    assert login.status_code == 200
