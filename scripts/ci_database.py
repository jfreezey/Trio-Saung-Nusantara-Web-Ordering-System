"""Fixture dan tes akses khusus database kosong lokal trio_test; bukan Supabase."""
import argparse
import os
from unittest.mock import patch

import db


def guard():
    if (os.getenv('APP_ENV') != 'test' or os.getenv('DB_NAME') != 'trio_test'
        or os.getenv('DB_HOST') not in ('localhost', '127.0.0.1')):
        raise ValueError('Hanya database lokal trio_test dengan APP_ENV=test.')


def prepare_upgrade():
    """Pasang 0001 + satu transaksi lama sebelum menjalankan migrasi baru."""
    baseline = db.ROOT / 'database/migrations/0001_initial_schema.sql'
    with db.connect() as conn:
        if conn.execute("SELECT to_regnamespace('app')").fetchone()[0] is not None:
            raise ValueError('Fixture upgrade membutuhkan database kosong.')
        conn.execute(baseline.read_text(encoding='utf-8'))
        conn.execute('CREATE SCHEMA app_meta')
        conn.execute('REVOKE ALL ON SCHEMA app_meta FROM PUBLIC')
        conn.execute('''CREATE TABLE app_meta.schema_migrations (
            filename text PRIMARY KEY, sha256 text NOT NULL,
            applied_at timestamptz NOT NULL DEFAULT now())''')
        conn.execute('INSERT INTO app_meta.schema_migrations(filename,sha256) VALUES (%s,%s)',
                     (baseline.name, db.checksum(baseline)))
        conn.execute((db.ROOT / 'database/seeds/001_demo_catalog.sql').read_text(encoding='utf-8'))
        conn.execute((db.ROOT / 'database/checks/upgrade_fixture.sql').read_text(encoding='utf-8'))
    print('PASS: fixture database lama siap.')


def test_role():
    password = 'disposable-ci-app-password'
    with patch('getpass.getpass', return_value=password):
        db.provision_app()
    db.sync_app_permissions()  # Aman dijalankan ulang untuk role yang sudah ada.
    os.environ['DB_APP_USER'] = 'trio_app'
    os.environ['DB_APP_PASSWORD'] = password
    db.check(True)
    with db.connect(as_app=True) as conn:
        role = conn.execute('''SELECT rolsuper,rolcreatedb,rolcreaterole,rolbypassrls
            FROM pg_roles WHERE rolname=current_user''').fetchone()
        assert role is not None and not any(role)
        for sql in ('SELECT * FROM app_meta.schema_migrations',
                    'DELETE FROM app.orders WHERE false',
                    'UPDATE app.payments SET total_amount=total_amount WHERE false',
                    "UPDATE app.spice_levels SET label='X' WHERE false",
                    'CREATE TABLE app.forbidden_test(id integer)'):
            conn.execute('SAVEPOINT privilege_check')
            denied = False
            try:
                conn.execute(sql)
            except db.pg.Error as exc:
                details = exc.args[0] if exc.args and isinstance(exc.args[0], dict) else {}
                denied = details.get('C') == '42501'
                if not denied:
                    raise
            finally:
                conn.execute('ROLLBACK TO SAVEPOINT privilege_check')
            assert denied, 'Izin yang seharusnya ditolak ternyata diberikan'
        conn.rollback()
    print('PASS: koneksi role aplikasi, RLS katalog, dan penolakan izin berbahaya.')


def assert_upgrade():
    with db.connect() as conn:
        row = conn.execute('''SELECT subtotal_amount,total_amount,tax_amount,tax_rate_snapshot
            FROM app.payments WHERE receipt_number='UPGRADE-LEGACY' ''').fetchone()
        assert row is not None and tuple(row) == (25000,25000,0,0)
        row = conn.execute("SELECT notes FROM app.order_items WHERE notes='Pedas: Pedas | tanpa bawang'").fetchone()
        assert row is not None
    print('PASS: total pembayaran dan notes historis tidak berubah.')


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('command', choices=['prepare-upgrade','assert-upgrade','test-role'])
    args = p.parse_args()
    guard()
    {'prepare-upgrade': prepare_upgrade, 'assert-upgrade': assert_upgrade,
     'test-role': test_role}[args.command]()
