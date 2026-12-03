import hashlib
import json
import os
import secrets
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from zoneinfo import ZoneInfo

WIB = ZoneInfo("Asia/Jakarta")

TAX_RATE = Decimal(os.getenv("TAX_RATE", "0"))
if TAX_RATE < 0 or TAX_RATE > 1:
    raise RuntimeError("TAX_RATE harus antara 0 dan 1 (contoh: 0.12 untuk 12%).")


def rupiah(value) -> int:
    """numeric(14,2) dari database (Decimal) -> int rupiah untuk JSON."""
    if value is None:
        return 0
    return int(Decimal(value))


def generate_code(prefix: str) -> str:
    """Kode yang mudah dibaca manusia, mis. ORD-20261123-7F3A9C2B."""
    today = datetime.now(WIB).strftime("%Y%m%d")
    return f"{prefix}-{today}-{secrets.token_hex(4).upper()}"


def sha256_hex(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def fingerprint(payload) -> str:
    """SHA-256 dari JSON yang dinormalisasi (urutan key tetap, tanpa spasi)."""
    normalized = json.dumps(payload, sort_keys=True, separators=(",", ":"), default=str)
    return sha256_hex(normalized)

def calc_tax(subtotal: int, tax_rate: Decimal) -> tuple[int, int]:
    """Hitung (tax_amount, total).

    Pakai ROUND_HALF_UP agar sama persis dengan PostgreSQL
    round(subtotal_amount * tax_rate_snapshot, 0). round() bawaan Python
    memakai banker's rounding (1250.5 -> 1250) dan bisa melanggar CHECK di DB.
    """
    tax = int((Decimal(subtotal) * tax_rate).quantize(Decimal("1"), rounding=ROUND_HALF_UP))
    return tax, subtotal + tax


def bill_breakdown(subtotal: int, tax_rate: Decimal) -> dict:
    """Rincian tagihan standar untuk respons API."""
    tax, total = calc_tax(subtotal, tax_rate)
    return {
        "subtotal": subtotal,
        "tax_rate": float(tax_rate),
        "tax_amount": tax,
        "total": total,
    }
