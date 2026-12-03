-- Menaikkan token_version mencabut semua JWT lama tanpa bergantung pada sinkronisasi jam server.
ALTER TABLE app.users
    ADD COLUMN token_version integer NOT NULL DEFAULT 0 CHECK (token_version >= 0),
    ADD COLUMN password_changed_at timestamptz;