-- Menyediakan penyimpanan pajak, BUKAN menetapkan tarif bisnis.
-- Transaksi lama dan backend lama tetap bernilai pajak 0.
ALTER TABLE app.payments
    ADD COLUMN tax_rate_snapshot numeric(5,4) NOT NULL DEFAULT 0
        CHECK (tax_rate_snapshot >= 0 AND tax_rate_snapshot <= 1),
    ADD COLUMN tax_amount numeric(14,2) NOT NULL DEFAULT 0
        CHECK (tax_amount >= 0 AND tax_amount <> 'NaN'::numeric);

-- Cari constraint dari 0001 berdasarkan definisi, bukan nama otomatis PostgreSQL.
DO $$
DECLARE old_constraint text; matched integer;
BEGIN
    SELECT count(*), min(conname::text) INTO matched, old_constraint
    FROM pg_constraint
    WHERE conrelid = 'app.payments'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%total_amount = subtotal_amount%';
    IF matched <> 1 THEN
        RAISE EXCEPTION 'Skema pembayaran berbeda dari baseline; periksa sebelum migrasi';
    END IF;
    EXECUTE format('ALTER TABLE app.payments DROP CONSTRAINT %I', old_constraint);
END;
$$;
ALTER TABLE app.payments
    ADD CONSTRAINT payments_tax_math CHECK (
        tax_amount = round(subtotal_amount * tax_rate_snapshot, 0)
    ),
    ADD CONSTRAINT payments_total_math CHECK (
        total_amount = subtotal_amount + tax_amount
    );

-- security_invoker mempertahankan pembatasan role pemanggil.
CREATE VIEW app.v_paid_sales_daily WITH (security_invoker = true) AS
SELECT (paid_at AT TIME ZONE 'Asia/Jakarta')::date AS sales_date,
       payment_method, count(*) AS transactions,
       sum(subtotal_amount) AS net_sales,
       sum(tax_amount) AS tax_collected,
       sum(total_amount) AS gross_collected
FROM app.payments
GROUP BY (paid_at AT TIME ZONE 'Asia/Jakarta')::date, payment_method;
REVOKE ALL ON app.v_paid_sales_daily FROM PUBLIC;
