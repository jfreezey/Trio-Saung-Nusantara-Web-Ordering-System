import threading

from fastapi import Depends
from psycopg.conninfo import make_conninfo
from psycopg.rows import dict_row
from psycopg_pool import ConnectionPool

from app.core import config

_conninfo_args = {
    "host": config.DB_HOST,
    "port": config.DB_PORT,
    "dbname": config.DB_NAME,
    "user": config.DB_APP_USER,
    "password": config.DB_APP_PASSWORD,
    "sslmode": config.DB_SSLMODE,
    "connect_timeout": 10,
    "application_name": "trio_saung_backend",
}
if config.DB_SSLROOTCERT:
    _conninfo_args["sslrootcert"] = config.DB_SSLROOTCERT

pool = ConnectionPool(
    conninfo=make_conninfo(**_conninfo_args),
    min_size=1,
    max_size=3 if config.IS_VERCEL else 5,
    # dict_row: hasil query  dict -> row["name"].
    kwargs={"row_factory": dict_row, "prepare_threshold": None},
    open=False,
)

_pool_lock = threading.Lock()
_pool_opened = False


def ensure_pool_open() -> None:
    """Buka pool secara aman (mendukung server normal maupun Vercel serverless)."""
    global _pool_opened
    if _pool_opened:
        return
    with _pool_lock:
        if not _pool_opened:
            pool.open(wait=True, timeout=15)
            _pool_opened = True


def close_pool() -> None:
    global _pool_opened
    with _pool_lock:
        pool.close()
        _pool_opened = False


def get_db():
    """Dependency FastAPI: satu koneksi = satu transaksi per request.

    Keluar normal -> COMMIT. Terjadi exception (termasuk HTTPException) -> ROLLBACK.
    """
    ensure_pool_open()
    with pool.connection() as conn:
        yield conn

# untuk client tidak pernah menerima "berhasil" untuk data yang ternyata gagal disimpan.
DbConn = Depends(get_db, scope="function")
