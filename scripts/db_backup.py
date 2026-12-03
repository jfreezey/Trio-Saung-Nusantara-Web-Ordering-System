"""Backup app + app_meta, dan restore HANYA ke database lokal kosong.

Memerlukan pg_dump dan pg_restore pada PATH. Tidak memasukkan password ke argumen.
Backup ini tidak mencakup storage Supabase, file gambar, maupun role global.
"""
import argparse
from datetime import datetime, timezone
import os
from pathlib import Path
import shutil
import subprocess
import sys

import db


def pg_environment():
    env = os.environ.copy()
    for source, target in {
        'DB_HOST': 'PGHOST', 'DB_PORT': 'PGPORT', 'DB_NAME': 'PGDATABASE',
        'DB_ADMIN_USER': 'PGUSER', 'DB_ADMIN_PASSWORD': 'PGPASSWORD',
        'DB_SSLMODE': 'PGSSLMODE', 'DB_SSLROOTCERT': 'PGSSLROOTCERT',
    }.items():
        value = os.getenv(source, '')
        if value:
            if source == 'DB_SSLROOTCERT':
                value = str((db.ROOT / value).resolve())
            env[target] = value
        else:
            env.pop(target, None)
    env['PGCONNECT_TIMEOUT'] = '15'
    for key in ('PGHOST', 'PGDATABASE', 'PGUSER', 'PGPASSWORD'):
        if not env.get(key):
            raise ValueError(f'Konfigurasi {key} belum lengkap.')
    return env


def run_pg(program, args, env):
    executable = shutil.which(program)
    if executable is None:
        raise ValueError(f'{program} tidak ditemukan; tambahkan folder bin PostgreSQL ke PATH.')
    # Jangan mencetak stderr yang dapat berisi host/user atau string koneksi.
    result = subprocess.run([executable, *args], env=env, capture_output=True, text=True)
    if result.returncode:
        raise ValueError(f'{program} gagal. Periksa versi client, koneksi, password, dan izin target.')
    return result.stdout


def backup(env):
    folder = db.ROOT / 'backups'
    folder.mkdir(exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
    path = folder / f'trio-app-{stamp}.dump'
    partial = path.with_suffix('.partial')
    try:
        run_pg('pg_dump', ['--no-password', '--format=custom', '--no-owner',
               '--schema=app', '--schema=app_meta', '--file', str(partial)], env)
        listing = run_pg('pg_restore', ['--list', str(partial)], env)
        if 'schema_migrations' not in listing or 'order_items' not in listing:
            raise ValueError('Backup tidak memuat struktur aplikasi dan ledger migrasi.')
        partial.replace(path)
    finally:
        partial.unlink(missing_ok=True)
    print('Backup dibuat:', path)
    print('Daftar isi terbaca. Lakukan restore drill untuk membuktikan pemulihan data.')


def restore_local(env, file):
    if (os.getenv('APP_ENV') != 'test'
        or os.getenv('DB_HOST') not in ('127.0.0.1', 'localhost')
        or os.getenv('DB_NAME') != 'trio_restore_test'):
        raise ValueError('Restore hanya untuk database lokal trio_restore_test dengan APP_ENV=test.')
    file = Path(file).resolve()
    if not file.is_file():
        raise ValueError('File backup tidak ditemukan.')
    with db.connect() as conn:
        if conn.execute("SELECT 1 FROM pg_namespace WHERE nspname IN ('app','app_meta')").fetchone():
            raise ValueError('Target sudah memuat schema app/app_meta. Gunakan database kosong.')
        # pg_restore --no-privileges masih memulihkan definisi RLS policy.
        # Policy mengacu pada nama role; buat placeholder tanpa login jika belum ada.
        if not conn.execute("SELECT 1 FROM pg_roles WHERE rolname='trio_app'").fetchone():
            conn.execute('CREATE ROLE trio_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS')
    run_pg('pg_restore', ['--no-password', '--exit-on-error', '--single-transaction',
           '--no-owner', '--no-privileges', '--dbname', env['PGDATABASE'], str(file)], env)
    print('Restore selesai. Izin/password aplikasi tidak dipulihkan; cek status dan verify dengan admin lokal.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest='command', required=True)
    sub.add_parser('backup')
    restore = sub.add_parser('restore-local')
    restore.add_argument('file')
    args = parser.parse_args()
    try:
        env = pg_environment()
        if args.command == 'backup':
            backup(env)
        else:
            restore_local(env, args.file)
    except (ValueError, OSError, db.pg.Error) as exc:
        print('GAGAL:', str(exc) if isinstance(exc, ValueError) else type(exc).__name__, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
