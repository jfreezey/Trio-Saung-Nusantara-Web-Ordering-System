import os
from pathlib import Path

from dotenv import load_dotenv
from decimal import Decimal, InvalidOperation


ROOT_DIR = Path(__file__).resolve().parents[3]
BACKEND_DIR = ROOT_DIR / "backend"

load_dotenv(ROOT_DIR / ".env", override=False, interpolate=False)


def _required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value or "ISI_" in value:
        raise RuntimeError(f"{name} belum diisi di file .env (root repo).")
    return value


APP_ENV = os.getenv("APP_ENV", "development")
IS_VERCEL = os.getenv("VERCEL") == "1"

DB_HOST = _required("DB_HOST")
DB_PORT = os.getenv("DB_PORT", "5432")
DB_NAME = os.getenv("DB_NAME", "postgres")
DB_APP_USER = _required("DB_APP_USER")
DB_APP_PASSWORD = _required("DB_APP_PASSWORD")
DB_SSLMODE = os.getenv("DB_SSLMODE", "require")
DB_SSLROOTCERT = os.getenv("DB_SSLROOTCERT", "")

# JWT untuk admin & kasir 
JWT_SECRET_KEY = _required("JWT_SECRET_KEY")
if len(JWT_SECRET_KEY) < 32:
    raise RuntimeError("JWT_SECRET_KEY minimal 32 karakter. Buat dengan secrets.token_urlsafe(48).")
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_EXPIRE_MINUTES = int(os.getenv("ACCESS_TOKEN_EXPIRE_MINUTES", "90"))

# Akses pelanggan dari QR 
CUSTOMER_ACCESS_HOURS = int(os.getenv("CUSTOMER_ACCESS_HOURS", "4"))

# Pajak (pecahan: 0.12 = 12%). Default 0 = pajak belum aktif.
def _load_tax_rate() -> Decimal:
    raw = os.getenv("TAX_RATE", "0").strip() or "0"
    try:
        rate = Decimal(raw)
    except InvalidOperation:
        raise RuntimeError("TAX_RATE harus berupa angka, contoh 0.12 untuk 12%.")
    if not rate.is_finite() or rate < 0 or rate > 1:
        raise RuntimeError("TAX_RATE harus antara 0 dan 1 (contoh: 0.12, bukan 12).")
    # Kolom DB tax_rate_snapshot = numeric(5,4) -> maksimal 4 angka di belakang koma.
    if rate != rate.quantize(Decimal("0.0001")):
        raise RuntimeError("TAX_RATE maksimal 4 angka di belakang koma.")
    return rate.quantize(Decimal("0.0001"))


TAX_RATE = _load_tax_rate()

# Frontend 
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "http://127.0.0.1:5500,http://localhost:5500").split(",")
    if origin.strip()
]
_vercel_host = os.getenv("VERCEL_PROJECT_PRODUCTION_URL") or os.getenv("VERCEL_URL") or ""
_default_frontend_url = f"https://{_vercel_host}" if (IS_VERCEL and _vercel_host) else "http://127.0.0.1:5500"
FRONTEND_BASE_URL = os.getenv("FRONTEND_BASE_URL", _default_frontend_url).rstrip("/")
CUSTOMER_MENU_PATH = "/frontend/components/customer/main.html"

# Upload gambar menu
STATIC_DIR = BACKEND_DIR / "static"
MENU_IMAGE_DIR = STATIC_DIR / "menu-images"
MAX_IMAGE_BYTES = 2 * 1024 * 1024  # 2 MB

# Opsional: Supabase Storage (jika diisi, gambar menu disimpan permanen di cloud, bukan disk lokal)
SUPABASE_URL = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
SUPABASE_SERVICE_ROLE_KEY = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
SUPABASE_STORAGE_BUCKET = os.getenv("SUPABASE_STORAGE_BUCKET", "menu-images").strip() or "menu-images"
USE_SUPABASE_STORAGE = bool(SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY)
