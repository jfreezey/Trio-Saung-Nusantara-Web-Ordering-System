-- Read-only; boleh dijalankan di Supabase SQL Editor sesudah migrasi.
SELECT filename, applied_at FROM app_meta.schema_migrations ORDER BY filename;
SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname='app' ORDER BY tablename;
SELECT code, label, sort_order, is_active FROM app.spice_levels ORDER BY sort_order;
SELECT c.name AS category, m.name, m.has_spicy_level, m.is_recommended, m.is_available
FROM app.menus m JOIN app.categories c ON c.id=m.category_id
ORDER BY c.sort_order,m.name;
SELECT o.order_code, i.menu_name_snapshot, i.quantity, i.spicy_level_code, i.spicy_label_snapshot
FROM app.order_items i JOIN app.orders o ON o.id=i.order_id
ORDER BY i.created_at DESC LIMIT 20;
SELECT count(*) AS payment_count, COALESCE(sum(subtotal_amount),0) AS subtotal,
       COALESCE(sum(tax_amount),0) AS tax, COALESCE(sum(total_amount),0) AS total
FROM app.payments;
SELECT * FROM app.v_paid_sales_daily ORDER BY sales_date DESC, payment_method LIMIT 30;
-- Tidak mengambil password_hash, token_hash, qr_token, atau data identitas staf.
