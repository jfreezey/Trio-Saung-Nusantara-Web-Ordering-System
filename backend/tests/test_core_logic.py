from decimal import Decimal
from types import SimpleNamespace
from uuid import uuid4

import jwt
import pytest
from fastapi import HTTPException
from pydantic import ValidationError

from app.core.rate_limit import RateLimiter
from app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from app.core.utils import bill_breakdown, calc_tax, fingerprint, generate_code, rupiah
from app.schemas.cashier import PaymentRequest
from app.schemas.menu import MenuCreate
from app.schemas.order import OrderItemIn
from app.schemas.user import CashierCreate


def test_calc_tax_matches_postgres_round_half_up():
    # 12505 * 0.10 = 1250.5 -> PostgreSQL round(numeric, 0) = 1251 (bukan 1250!)
    tax, total = calc_tax(12505, Decimal("0.10"))
    assert tax == 1251
    assert total == 13756

    # 12515 * 0.10 = 1251.5 -> 1252
    tax2, total2 = calc_tax(12515, Decimal("0.10"))
    assert tax2 == 1252
    assert total2 == 13767

    # Pajak 0%
    tax0, total0 = calc_tax(45000, Decimal("0"))
    assert tax0 == 0
    assert total0 == 45000

    # Pajak 12%
    tax12, total12 = calc_tax(50000, Decimal("0.12"))
    assert tax12 == 6000
    assert total12 == 56000


def test_bill_breakdown_format():
    result = bill_breakdown(100000, Decimal("0.12"))
    assert result == {
        "subtotal": 100000,
        "tax_rate": 0.12,
        "tax_amount": 12000,
        "total": 112000,
    }


def test_utils_rupiah_fingerprint_and_code():
    assert rupiah(None) == 0
    assert rupiah(Decimal("25000.00")) == 25000

    # Urutan key berbeda harus menghasilkan fingerprint identik
    assert fingerprint({"a": 1, "b": 2}) == fingerprint({"b": 2, "a": 1})
    assert len(fingerprint({"x": 1})) == 64

    code = generate_code("ORD")
    assert code.startswith("ORD-")
    assert len(code.split("-")) == 3


def test_password_and_jwt_token_version():
    hashed = hash_password("RahasiaKuat12345!")
    assert verify_password("RahasiaKuat12345!", hashed) is True
    assert verify_password("SalahPassword123", hashed) is False
    assert verify_password("apa-saja", None) is False

    token = create_access_token("11111111-1111-4111-8111-111111111111", "admin", token_version=3)
    payload = decode_access_token(token)
    assert payload["sub"] == "11111111-1111-4111-8111-111111111111"
    assert payload["role"] == "admin"
    assert payload["ver"] == 3

    with pytest.raises(jwt.InvalidTokenError):
        decode_access_token("bukan.token.valid")


def test_rate_limiter_blocks_after_limit():
    limiter = RateLimiter(max_calls=2, period_seconds=60, scope="test")
    req = SimpleNamespace(client=SimpleNamespace(host="127.0.0.1"))

    limiter(req)
    limiter(req)
    with pytest.raises(HTTPException) as exc:
        limiter(req)
    assert exc.value.status_code == 429
    assert "Retry-After" in exc.value.headers

    limiter.reset()
    limiter(req)


def test_payment_request_schema_rules():
    # Cash wajib cash_received
    with pytest.raises(ValidationError):
        PaymentRequest(payment_key=uuid4(), payment_method="cash", cash_received=None)

    # Non-cash melarang cash_received
    with pytest.raises(ValidationError):
        PaymentRequest(payment_key=uuid4(), payment_method="qris", cash_received=50000)

    # Method tidak valid ("debit" bukan "debit_card") ditolak
    with pytest.raises(ValidationError):
        PaymentRequest(payment_key=uuid4(), payment_method="debit")

    # Valid cash & valid debit_card
    p_cash = PaymentRequest(payment_key=uuid4(), payment_method="cash", cash_received=50000)
    assert p_cash.cash_received == 50000
    p_card = PaymentRequest(payment_key=uuid4(), payment_method="debit_card")
    assert p_card.cash_received is None


def test_user_menu_and_order_schemas():
    # Password kasir minimal 12 karakter
    with pytest.raises(ValidationError):
        CashierCreate(name="Budi", email="budi@saung.com", password="pendek")

    valid_cashier = CashierCreate(name="Budi", email="budi@saung.com", password="PasswordKuat123!")
    assert valid_cashier.email == "budi@saung.com"

    # MenuCreate menerima has_spicy_level dan is_recommended
    m = MenuCreate(
        name="Nasi Goreng",
        price=25000,
        category_id=uuid4(),
        has_spicy_level=True,
        is_recommended=True,
    )
    assert m.has_spicy_level is True
    assert m.is_recommended is True

    # OrderItemIn membersihkan notes kosong & validasi pattern spicy_level_code
    item = OrderItemIn(menu_id=uuid4(), quantity=2, notes="   ", spicy_level_code="hot")
    assert item.notes is None
    assert item.spicy_level_code == "hot"

    with pytest.raises(ValidationError):
        OrderItemIn(menu_id=uuid4(), quantity=1, spicy_level_code="INVALID-CODE")
