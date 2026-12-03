"""Endpoint daftar pilihan level pedas (publik)."""
from fastapi import APIRouter

from app.core.database import DbConn

router = APIRouter(prefix="/api/spice-levels", tags=["Spice Levels"])


@router.get("")
def get_spice_levels(conn=DbConn):
    """Daftar pilihan level pedas yang aktif dari tabel app.spice_levels."""
    rows = conn.execute(
        """SELECT code, label, sort_order
           FROM app.spice_levels
           WHERE is_active
           ORDER BY sort_order, label"""
    ).fetchall()
    return {"success": True, "data": rows}