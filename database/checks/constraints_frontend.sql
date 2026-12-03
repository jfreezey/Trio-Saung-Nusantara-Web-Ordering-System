-- Hanya dijalankan db.py test-constraints pada database lokal trio_test.
DO $$
DECLARE actor uuid; tab uuid; sess uuid; access_id uuid; ord uuid; item uuid; menu uuid;
BEGIN
    INSERT INTO app.users(name,email,password_hash,role)
        VALUES ('Test Cashier','frontend-test@example.invalid','test-only','cashier')
        RETURNING id INTO actor;
    INSERT INTO app.restaurant_tables(table_number) VALUES ('TEST-FRONTEND') RETURNING id INTO tab;
    INSERT INTO app.ordering_sessions(session_code,session_type,table_id)
        VALUES ('TEST-FRONTEND','table',tab) RETURNING id INTO sess;
    INSERT INTO app.customer_accesses(token_hash,access_type,table_id,table_epoch,session_id,expires_at)
        VALUES (repeat('f',64),'table',tab,0,sess,now()+interval '1 hour') RETURNING id INTO access_id;
    INSERT INTO app.orders(order_code,session_id,customer_access_id,fulfillment_type,checkout_key,checkout_fingerprint)
        VALUES ('TEST-FRONTEND',sess,access_id,'dine_in',gen_random_uuid(),repeat('f',64)) RETURNING id INTO ord;
    SELECT id INTO STRICT menu FROM app.menus WHERE id='20000000-0000-4000-8000-000000000001';
    UPDATE app.menus SET has_spicy_level=true WHERE id=menu;
    INSERT INTO app.order_items(order_id,menu_id,menu_name_snapshot,unit_price_snapshot,original_quantity,quantity,spicy_level_code)
        VALUES (ord,menu,'Nasi Test',25000,2,2,'hot') RETURNING id INTO item;
    IF (SELECT spicy_label_snapshot FROM app.order_items WHERE id=item) <> 'Pedas' THEN
        RAISE EXCEPTION 'FAIL: snapshot label';
    END IF;
    UPDATE app.spice_levels SET label='Pedas Baru' WHERE code='hot';
    IF (SELECT spicy_label_snapshot FROM app.order_items WHERE id=item) <> 'Pedas' THEN
        RAISE EXCEPTION 'FAIL: histori ikut berubah';
    END IF;
    BEGIN
        UPDATE app.order_items SET spicy_level_code='medium' WHERE id=item;
        RAISE EXCEPTION 'FAIL: pilihan historis dapat diubah';
    EXCEPTION WHEN check_violation THEN NULL; END;
    BEGIN
        INSERT INTO app.order_items(order_id,menu_id,menu_name_snapshot,unit_price_snapshot,original_quantity,quantity,spicy_level_code)
            VALUES (ord,menu,'Test',1,1,1,'invalid');
        RAISE EXCEPTION 'FAIL: kode pedas invalid diterima';
    EXCEPTION WHEN check_violation OR foreign_key_violation THEN NULL; END;
    UPDATE app.spice_levels SET is_active=false WHERE code='medium';
    BEGIN
        INSERT INTO app.order_items(order_id,menu_id,menu_name_snapshot,unit_price_snapshot,original_quantity,quantity,spicy_level_code)
            VALUES (ord,menu,'Test',1,1,1,'medium');
        RAISE EXCEPTION 'FAIL: level nonaktif diterima';
    EXCEPTION WHEN check_violation THEN NULL; END;
    UPDATE app.menus SET has_spicy_level=false WHERE id=menu;
    BEGIN
        INSERT INTO app.order_items(order_id,menu_id,menu_name_snapshot,unit_price_snapshot,original_quantity,quantity,spicy_level_code)
            VALUES (ord,menu,'Test',1,1,1,'hot');
        RAISE EXCEPTION 'FAIL: menu tanpa opsi pedas diterima';
    EXCEPTION WHEN check_violation THEN NULL; END;
    -- Kompatibilitas payload lama; quantity tetap bisa dikoreksi setelah opsi dinonaktifkan.
    INSERT INTO app.order_items(order_id,menu_id,menu_name_snapshot,unit_price_snapshot,original_quantity,quantity,notes)
        VALUES (ord,menu,'Legacy',1,1,1,'Pedas: Pedas');
    UPDATE app.order_items SET quantity=1 WHERE id=item;
    BEGIN
        INSERT INTO app.payments(receipt_number,session_id,subtotal_amount,total_amount,tax_rate_snapshot,tax_amount,
                                 payment_method,paid_by,payment_key,payment_fingerprint)
            VALUES ('INVALID-TAX',sess,50000,56001,0.12,6001,'qris',actor,gen_random_uuid(),repeat('e',64));
        RAISE EXCEPTION 'FAIL: perhitungan pajak salah diterima';
    EXCEPTION WHEN check_violation THEN NULL; END;
    BEGIN
        INSERT INTO app.payments(receipt_number,session_id,subtotal_amount,total_amount,tax_rate_snapshot,tax_amount,
                                 payment_method,paid_by,payment_key,payment_fingerprint)
            VALUES ('INVALID-TOTAL',sess,50000,50000,0.12,6000,'qris',actor,gen_random_uuid(),repeat('e',64));
        RAISE EXCEPTION 'FAIL: total salah diterima';
    EXCEPTION WHEN check_violation THEN NULL; END;
    INSERT INTO app.payments(receipt_number,session_id,subtotal_amount,total_amount,tax_rate_snapshot,tax_amount,
                             payment_method,paid_by,payment_key,payment_fingerprint)
        VALUES ('VALID-TAX',sess,50000,56000,0.12,6000,'qris',actor,gen_random_uuid(),repeat('e',64));
END;
$$;
