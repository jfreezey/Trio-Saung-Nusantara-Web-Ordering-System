-- Tambahan untuk frontend pada baseline 77db673. Jalankan melalui db.py migrate.
-- Tidak mengubah atau menghapus catatan pesanan lama.
CREATE TABLE app.spice_levels (
    code text PRIMARY KEY CHECK (code ~ '^[a-z][a-z0-9_]*$'),
    label text NOT NULL CHECK (btrim(label) <> ''),
    sort_order integer NOT NULL UNIQUE CHECK (sort_order >= 0),
    is_active boolean NOT NULL DEFAULT true
);
INSERT INTO app.spice_levels(code, label, sort_order) VALUES
    ('none', 'Tidak Pedas', 0),
    ('medium', 'Sedang', 1),
    ('hot', 'Pedas', 2);
ALTER TABLE app.spice_levels ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app.spice_levels FROM PUBLIC;

ALTER TABLE app.menus
    ADD COLUMN has_spicy_level boolean NOT NULL DEFAULT false,
    ADD COLUMN is_recommended boolean NOT NULL DEFAULT false;

ALTER TABLE app.order_items
    ADD COLUMN spicy_level_code text REFERENCES app.spice_levels(code) ON DELETE RESTRICT,
    ADD COLUMN spicy_label_snapshot text,
    ADD CONSTRAINT order_items_spicy_pair CHECK (
        (spicy_level_code IS NULL AND spicy_label_snapshot IS NULL)
        OR (spicy_level_code IS NOT NULL AND spicy_label_snapshot IS NOT NULL
            AND btrim(spicy_label_snapshot) <> '')
    );

-- NULL tetap diizinkan untuk backend lama. Backend baru wajib mewajibkan
-- pilihan pada menu has_spicy_level=true. Jangan menebak isi notes lama.
CREATE FUNCTION app.snapshot_spicy_choice() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog AS $$
DECLARE chosen_label text;
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF NEW.menu_id IS DISTINCT FROM OLD.menu_id
           OR NEW.spicy_level_code IS DISTINCT FROM OLD.spicy_level_code
           OR NEW.spicy_label_snapshot IS DISTINCT FROM OLD.spicy_label_snapshot THEN
            RAISE EXCEPTION 'Pilihan item historis tidak boleh diubah'
                USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    IF NEW.spicy_level_code IS NULL THEN
        IF NEW.spicy_label_snapshot IS NOT NULL THEN
            RAISE EXCEPTION 'Label pedas memerlukan kode' USING ERRCODE = '23514';
        END IF;
        RETURN NEW;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM app.menus WHERE id = NEW.menu_id AND has_spicy_level) THEN
        RAISE EXCEPTION 'Menu ini tidak menyediakan pilihan pedas' USING ERRCODE = '23514';
    END IF;
    SELECT label INTO chosen_label FROM app.spice_levels
        WHERE code = NEW.spicy_level_code AND is_active;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Pilihan pedas tidak valid atau nonaktif' USING ERRCODE = '23514';
    END IF;
    NEW.spicy_label_snapshot = chosen_label;
    RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION app.snapshot_spicy_choice() FROM PUBLIC;
CREATE TRIGGER snapshot_spicy_choice
    BEFORE INSERT OR UPDATE OF menu_id, spicy_level_code, spicy_label_snapshot
    ON app.order_items FOR EACH ROW EXECUTE FUNCTION app.snapshot_spicy_choice();

-- Kategori memang sudah ada di navigasi frontend; pertahankan kategori yang ada.
INSERT INTO app.categories(name, sort_order) VALUES ('Sambal', 4)
    ON CONFLICT DO NOTHING;
