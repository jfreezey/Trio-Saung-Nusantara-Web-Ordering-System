"""Endpoint manajemen akun admin & kasir. Hanya untuk admin."""
from uuid import UUID

from fastapi import APIRouter, Depends

from app.core.database import DbConn
from app.core.deps import require_admin
from app.schemas.user import CashierCreate, ResetPasswordRequest, UserUpdate
from app.services import user_services

router = APIRouter(prefix="/api/users", tags=["Users"], dependencies=[Depends(require_admin)])


@router.get("")
def get_users(conn=DbConn):
    """Daftar seluruh akun admin & kasir (tanpa password_hash)."""
    return {"success": True, "data": user_service.list_users(conn)}


@router.post("", status_code=201)
def create_cashier(body: CashierCreate, conn=DbConn):
    """Membuat akun kasir baru."""
    data = user_service.create_cashier(conn, body.name, body.email, body.password)
    return {"success": True, "message": "Akun kasir berhasil dibuat.", "data": data}


@router.patch("/{user_id}")
def update_user(user_id: UUID, body: UserUpdate, conn=DbConn):
    """Ubah nama atau status aktif/nonaktif akun."""
    data = user_service.update_user(conn, user_id, body.name, body.is_active)
    return {"success": True, "message": "Akun berhasil diperbarui.", "data": data}


@router.put("/{user_id}/password")
def reset_password(user_id: UUID, body: ResetPasswordRequest, conn=DbConn):
    """Reset kata sandi akun kasir oleh admin."""
    user_service.reset_cashier_password(conn, user_id, body.new_password)
    return {"success": True, "message": "Kata sandi kasir berhasil direset."}