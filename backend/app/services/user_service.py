"""Query & aturan bisnis manajemen akun admin & kasir."""
from fastapi import HTTPException, status
from psycopg import errors

from app.core.security import hash_password

COLUMNS = "id, name, email, role, is_active, created_at"

NOT_FOUND = HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Akun tidak ditemukan.")
DUPLICATE_EMAIL = HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Email sudah terdaftar.")


def list_users(conn) -> list[dict]:
    return conn.execute(
        f"""SELECT {COLUMNS}
            FROM app.users
            ORDER BY (role = 'admin') DESC, is_active DESC, name"""
    ).fetchall()


def create_cashier(conn, name: str, email: str, password: str) -> dict:
    clean_name = name.strip()
    if not clean_name:
        raise HTTPException(status_code=400, detail="Nama tidak boleh kosong.")

    try:
        return conn.execute(
            f"""INSERT INTO app.users (name, email, password_hash, role)
                VALUES (%s, %s, %s, 'cashier')
                RETURNING {COLUMNS}""",
            (clean_name, email.strip().lower(), hash_password(password)),
        ).fetchone()
    except errors.UniqueViolation:
        raise DUPLICATE_EMAIL


def update_user(conn, user_id, name: str | None, is_active: bool | None) -> dict:
    if name is None and is_active is None:
        raise HTTPException(status_code=400, detail="Tidak ada data yang diubah.")

    current = conn.execute(
        "SELECT id, name, role, is_active FROM app.users WHERE id = %s FOR UPDATE",
        (user_id,),
    ).fetchone()
    if current is None:
        raise NOT_FOUND

    if current["role"] == "admin" and is_active is False:
        raise HTTPException(
            status_code=400,
            detail="Akun admin utama tidak boleh dinonaktifkan.",
        )

    new_name = current["name"]
    if name is not None:
        new_name = name.strip()
        if not new_name:
            raise HTTPException(status_code=400, detail="Nama tidak boleh kosong.")

    new_active = current["is_active"] if is_active is None else is_active

    return conn.execute(
        f"""UPDATE app.users
            SET name = %s, is_active = %s
            WHERE id = %s
            RETURNING {COLUMNS}""",
        (new_name, new_active, user_id),
    ).fetchone()


def reset_cashier_password(conn, user_id, new_password: str) -> None:
    current = conn.execute(
        "SELECT id, role FROM app.users WHERE id = %s FOR UPDATE",
        (user_id,),
    ).fetchone()
    if current is None:
        raise NOT_FOUND
    if current["role"] == "admin":
        raise HTTPException(
            status_code=400,
            detail="Gunakan endpoint PUT /api/auth/password untuk mengubah sandi admin.",
        )

    conn.execute(
        """UPDATE app.users
           SET password_hash = %s,
               token_version = token_version + 1,
               password_changed_at = now()
           WHERE id = %s""",
        (hash_password(new_password), user_id),
    )
