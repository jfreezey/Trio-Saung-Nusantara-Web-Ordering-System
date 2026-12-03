import os
import sys
from pathlib import Path
from unittest.mock import MagicMock

import pytest

# Pastikan folder backend/ ada di sys.path saat pytest dijalankan dari root repo.
BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

# Default aman untuk CI / environment tanpa file .env (tidak menimpa env yang sudah ada).
os.environ.setdefault("APP_ENV", "test")
os.environ.setdefault("DB_HOST", "localhost")
os.environ.setdefault("DB_PORT", "5432")
os.environ.setdefault("DB_NAME", "trio_test")
os.environ.setdefault("DB_APP_USER", "trio_app")
os.environ.setdefault("DB_APP_PASSWORD", "test-only-password")
os.environ.setdefault("DB_SSLMODE", "disable")
os.environ.setdefault("JWT_SECRET_KEY", "test-secret-key-minimal-32-karakter-aman-123456")
os.environ.setdefault("TAX_RATE", "0")

from fastapi.testclient import TestClient  # noqa: E402

from app.core import database  # noqa: E402
from app.core.rate_limit import checkout_limiter, customer_access_limiter, login_limiter  # noqa: E402
from app.main import app  # noqa: E402


@pytest.fixture(autouse=True)
def reset_rate_limiters():
    login_limiter.reset()
    customer_access_limiter.reset()
    checkout_limiter.reset()
    yield


@pytest.fixture
def fake_conn():
    """Mock koneksi database agar test API tidak menyentuh DB nyata."""
    return MagicMock(name="fake_db_conn")


@pytest.fixture
def client(monkeypatch, fake_conn):
    """TestClient FastAPI dengan pool & get_db di-mock."""
    monkeypatch.setattr(database.pool, "open", lambda *a, **kw: None)
    monkeypatch.setattr(database.pool, "close", lambda *a, **kw: None)

    def _override_get_db():
        yield fake_conn

    app.dependency_overrides[database.get_db] = _override_get_db
    try:
        with TestClient(app, raise_server_exceptions=False) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
