-- Hanya ci_database.py prepare-upgrade pada database tes kosong.
DO $$
DECLARE actor uuid; tab uuid; sess uuid; access_id uuid; ord uuid;
BEGIN
    INSERT INTO app.users(name,email,password_hash,role)
        VALUES ('Upgrade Test','upgrade@example.invalid','test-only','cashier') RETURNING id INTO actor;
    INSERT INTO app.restaurant_tables(table_number) VALUES ('UPGRADE') RETURNING id INTO tab;
    INSERT INTO app.ordering_sessions(session_code,session_type,table_id)
        VALUES ('UPGRADE','table',tab) RETURNING id INTO sess;
    INSERT INTO app.customer_accesses(token_hash,access_type,table_id,table_epoch,session_id,expires_at)
        VALUES (repeat('9',64),'table',tab,0,sess,now()+interval '1 hour') RETURNING id INTO access_id;
    INSERT INTO app.orders(order_code,session_id,customer_access_id,fulfillment_type,checkout_key,checkout_fingerprint)
        VALUES ('UPGRADE',sess,access_id,'dine_in',gen_random_uuid(),repeat('9',64)) RETURNING id INTO ord;
    INSERT INTO app.order_items(order_id,menu_id,menu_name_snapshot,unit_price_snapshot,original_quantity,quantity,notes)
        VALUES (ord,'20000000-0000-4000-8000-000000000001','Nama Lama',25000,1,1,'Pedas: Pedas | tanpa bawang');
    INSERT INTO app.payments(receipt_number,session_id,subtotal_amount,total_amount,
                             payment_method,paid_by,payment_key,payment_fingerprint)
        VALUES ('UPGRADE-LEGACY',sess,25000,25000,'qris',actor,gen_random_uuid(),repeat('9',64));
    UPDATE app.ordering_sessions SET status='paid',closed_at=clock_timestamp(),closed_by=actor WHERE id=sess;
END;
$$;
