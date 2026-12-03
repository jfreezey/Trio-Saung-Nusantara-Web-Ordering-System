from contextlib import contextmanager
from unittest.mock import MagicMock
from uuid import uuid4

from app.core import database
from app.core.security import create_access_token
from app.services import cashier_service, report_service, user_service

ADMIN_ID = uuid4()
CASHIER_ID = uuid4()


def _auth_header(user_id, role: str, token_version: int = 0) -> dict[str, str]:
    token = create_access_token(str(user_id), role, token_version=token_version)
    return {"Authorization": f"Bearer {token}"}


def _mock_user_lookup(fake_conn, user_id, role: str, token_version: int = 0):
    fake_conn.execute.return_value.fetchone.side_effect = lambda: {
        "id": user_id,
        "name": "Admin Saung" if role == "admin" else "Kasir Saung",
        "email": f"{role}@saung.com",
        "role": role,
        "token_version": token_version,
    }


def test_home_and_security_headers(client):
    res = client.get("/")
    assert res.status_code == 200
    assert res.json()["success"] is True
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["referrer-policy"] == "no-referrer"


def test_readiness_check_ok_and_unavailable(client, monkeypatch):
    @contextmanager
    def _ok_conn(timeout=3):
        yield MagicMock()

    monkeypatch.setattr(database.pool, "connection", _ok_conn)
    res_ok = client.get("/health/ready")
    assert res_ok.status_code == 200
    assert res_ok.json()["status"] == "ready"

    @contextmanager
    def _broken_conn(timeout=3):
        raise RuntimeError("DB down")
        yield  # pragma: no cover

    monkeypatch.setattr(database.pool, "connection", _broken_conn)
    res_fail = client.get("/health/ready")
    assert res_fail.status_code == 503
    assert res_fail.json()["status"] == "unavailable"


def test_spice_levels_is_public(client, fake_conn):
    fake_conn.execute.return_value.fetchall.return_value = [
        {"code": "none", "label": "Tidak Pedas", "sort_order": 0},
        {"code": "medium", "label": "Sedang", "sort_order": 1},
        {"code": "hot", "label": "Pedas", "sort_order": 2},
    ]
    res = client.get("/api/spice-levels")
    assert res.status_code == 200
    assert len(res.json()["data"]) == 3


def test_unauthenticated_requests_rejected_401(client):
    for path in (
        "/api/auth/me",
        "/api/users",
        "/api/cashier/summary",
        "/api/cashier/tables",
        "/api/cashier/transactions",
        "/api/reports/summary",
    ):
        res = client.get(path)
        assert res.status_code == 401, f"Expected 401 for {path}, got {res.status_code}"


def test_stale_token_version_rejected_401(client, fake_conn):
    # DB sudah naik ke token_version=2, tapi client masih kirim token lama (ver=1)
    _mock_user_lookup(fake_conn, ADMIN_ID, "admin", token_version=2)
    res = client.get("/api/auth/me", headers=_auth_header(ADMIN_ID, "admin", token_version=1))
    assert res.status_code == 401


def test_rbac_cashier_cannot_access_admin_endpoints(client, fake_conn):
    _mock_user_lookup(fake_conn, CASHIER_ID, "cashier", token_version=0)
    headers = _auth_header(CASHIER_ID, "cashier", token_version=0)

    for path in ("/api/users", "/api/reports/summary", "/api/reports/transactions", "/api/tables"):
        res = client.get(path, headers=headers)
        assert res.status_code == 403, f"Expected 403 for cashier on {path}, got {res.status_code}"


def test_rbac_admin_cannot_pay_session(client, fake_conn):
    _mock_user_lookup(fake_conn, ADMIN_ID, "admin", token_version=0)
    headers = _auth_header(ADMIN_ID, "admin", token_version=0)

    res = client.post(
        f"/api/cashier/sessions/{uuid4()}/payment",
        headers=headers,
        json={"payment_key": str(uuid4()), "payment_method": "qris"},
    )
    assert res.status_code == 403


def test_admin_can_list_users_and_reports(client, fake_conn, monkeypatch):
    _mock_user_lookup(fake_conn, ADMIN_ID, "admin", token_version=0)
    headers = _auth_header(ADMIN_ID, "admin", token_version=0)

    monkeypatch.setattr(
        user_service,
        "list_users",
        lambda conn: [{"id": str(ADMIN_ID), "name": "Admin", "email": "admin@saung.com", "role": "admin", "is_active": True}],
    )
    res_users = client.get("/api/users", headers=headers)
    assert res_users.status_code == 200
    assert "password_hash" not in res_users.json()["data"][0]

    monkeypatch.setattr(
        report_service,
        "summary",
        lambda conn, df, dt: {
            "date_from": str(df),
            "date_to": str(dt),
            "transactions": 2,
            "total_items_sold": 15,
            "net_sales": 100000,
            "tax_collected": 0,
            "revenue": 100000,
            "average_per_transaction": 50000,
            "by_payment_method": [],
            "daily": [],
            "top_menus": [],
        },
    )
    res_rep = client.get("/api/reports/summary", headers=headers)
    assert res_rep.status_code == 200
    assert res_rep.json()["data"]["total_items_sold"] == 15


def test_cashier_can_access_summary_tables_and_transactions(client, fake_conn, monkeypatch):
    _mock_user_lookup(fake_conn, CASHIER_ID, "cashier", token_version=0)
    headers = _auth_header(CASHIER_ID, "cashier", token_version=0)

    monkeypatch.setattr(
        cashier_service,
        "get_today_summary",
        lambda conn: {
            "date": "2026-12-03",
            "today_sales": 75000,
            "paid_transactions": 2,
            "unpaid_tables": 1,
            "today_orders": 3,
        },
    )
    res_sum = client.get("/api/cashier/summary", headers=headers)
    assert res_sum.status_code == 200
    assert res_sum.json()["data"]["today_sales"] == 75000

    monkeypatch.setattr(
        cashier_service,
        "list_tables_for_cashier",
        lambda conn: [{"id": str(uuid4()), "table_number": "1", "has_open_session": False, "total": 0}],
    )
    res_tbl = client.get("/api/cashier/tables", headers=headers)
    assert res_tbl.status_code == 200
    assert "qr_token" not in res_tbl.json()["data"][0]

    monkeypatch.setattr(
        cashier_service,
        "list_transactions",
        lambda conn, df, dt, search, pm, limit, offset: {
            "total_count": 0,
            "limit": limit,
            "offset": offset,
            "items": [],
        },
    )
    res_trx = client.get("/api/cashier/transactions", headers=headers)
    assert res_trx.status_code == 200
    assert res_trx.json()["data"]["items"] == []


def test_validation_error_never_leaks_password(client):
    res = client.post(
        "/api/auth/login",
        json={"email": "bukan-email", "password": "SuperSecretPassword123!"},
    )
    assert res.status_code == 422
    assert "SuperSecretPassword123!" not in res.text


def test_receipt_keeps_different_spicy_levels_separate(monkeypatch):
    session_id = uuid4()
    fake_detail = {
        "id": session_id,
        "session_code": "SES-20261203-AAAA",
        "table_number": "1",
        "orders": [
            {
                "items": [
                    {
                        "menu_name": "Nasi Goreng",
                        "unit_price": 25000,
                        "spicy_level_code": "none",
                        "spicy_label_snapshot": "Tidak Pedas",
                        "notes": None,
                        "quantity": 1,
                        "subtotal": 25000,
                    },
                    {
                        "menu_name": "Nasi Goreng",
                        "unit_price": 25000,
                        "spicy_level_code": "hot",
                        "spicy_label_snapshot": "Pedas",
                        "notes": None,
                        "quantity": 2,
                        "subtotal": 50000,
                    },
                ]
            }
        ],
        "payment": {
            "receipt_number": "RCP-20261203-BBBB",
            "payment_method": "qris",
            "subtotal": 75000,
            "tax_rate": 0.0,
            "tax_amount": 0,
            "total": 75000,
            "cash_received": None,
            "change": 0,
            "paid_at": "2026-12-03T12:00:00+07:00",
            "cashier_name": "Kasir Saung",
        },
    }
    monkeypatch.setattr(cashier_service, "get_session_detail", lambda conn, sid: fake_detail)

    receipt = cashier_service.get_receipt(MagicMock(), session_id)
    assert len(receipt["items"]) == 2
    levels = {i["spicy_level_code"]: i["quantity"] for i in receipt["items"]}
    assert levels == {"none": 1, "hot": 2}
