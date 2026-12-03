const TAX_RATE = 0.12;

function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function padNomor(n) {
    const str = String(n ?? "").trim();
    return /^\d+$/.test(str) ? str.padStart(2, "0") : str;
}

function formatDateTime(iso) {
    if (!iso) return "";

    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";

    const tanggal = new Intl.DateTimeFormat("id-ID", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        timeZone: "Asia/Jakarta"
    }).format(d);

    const jam = new Intl.DateTimeFormat("id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Jakarta"
    })
        .format(d)
        .replace(":", ".");

    return `${tanggal} • ${jam}`;
}

// ambil nomor meja dari sessionStorage atau url
function getTableNumber() {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = params.get("table") || params.get("meja");
    if (fromUrl) {
        sessionStorage.setItem("tsn_table_number", fromUrl);
        return fromUrl;
    }

    return sessionStorage.getItem("tsn_table_number") || "";
}

// Ambil SEMUA pesanan pada sesi meja dari backend.
// Satu sesi meja bisa berisi banyak pesanan (checkout berkali-kali).
async function fetchActiveOrders() {
    const token = sessionStorage.getItem("tsn_customer_token");
    if (!token || typeof getCustomerTable !== "function") return null;

    try {
        const res = await getCustomerTable(token);
        const data = res?.data ?? res;

        if (data && Array.isArray(data.orders) && data.orders.length > 0) {
            return data;
        }
    } catch (_) {}

    return null;
}

// fallback: pesanan terakhir yang tersimpan di sessionStorage
function getStoredLastOrder() {
    try {
        const raw = sessionStorage.getItem("tsn_last_order");
        if (!raw) return null;

        const parsed = JSON.parse(raw);

        if (Array.isArray(parsed)) {
            return { orders: [{ items: parsed }] };
        }

        if (parsed && typeof parsed === "object") {
            return {
                orders: [
                    {
                        id: parsed.id || parsed.order_id,
                        order_code: parsed.order_code,
                        created_at: parsed.created_at,
                        status: parsed.status,
                        items: parsed.items || parsed.order_items || []
                    }
                ],
                subtotal: parsed.subtotal,
                tax_amount: parsed.tax_amount,
                tax_rate: parsed.tax_rate,
                total: parsed.total
            };
        }
    } catch (_) {}

    return null;
}

// normalisasi payload menjadi array pesanan, pesanan terbaru paling atas
function normalizeOrders(payload) {
    if (!payload) return [];

    let orders = [];

    if (Array.isArray(payload.orders)) {
        orders = payload.orders;
    } else if (Array.isArray(payload.items) && payload.items.length > 0) {
        orders = [payload];
    } else if (Array.isArray(payload)) {
        orders = [{ items: payload }];
    }

    // hanya pesanan yang memiliki item
    orders = orders.filter(
        (order) => Array.isArray(order.items) && order.items.length > 0
    );

    // pesanan terbaru di urutan pertama
    orders.sort((a, b) => {
        const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
        const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
        return timeB - timeA;
    });

    return orders;
}

// buat elemen satu baris item pesanan
function createItemElement(item) {
    const qty = Number(item.quantity ?? item.qty ?? 1);
    const unitPrice = Number(item.unit_price ?? item.price ?? 0);
    const itemTotal = Number(item.subtotal ?? unitPrice * qty);

    const name = item.menu_name || item.name || "Menu";
    const spicy = item.spicy_label_snapshot || item.spicy_level || item.spicyLevel || "";
    const note = item.note || item.notes || item.catatan || "";
    const rawImg = item.image_url || item.image || "";
    const imgSrc = rawImg && typeof apiImageUrl === "function" ? apiImageUrl(rawImg) : rawImg;

    const article = document.createElement("article");
    article.className = "order-item";

    // thumbnail gambar atau kotak gelap
    let thumbEl;
    if (imgSrc) {
        thumbEl = document.createElement("img");
        thumbEl.className = "item-thumb";
        thumbEl.src = imgSrc;
        thumbEl.alt = name;
        thumbEl.loading = "lazy";
    } else {
        thumbEl = document.createElement("div");
        thumbEl.className = "item-thumb";
        thumbEl.setAttribute("aria-hidden", "true");
    }
    article.appendChild(thumbEl);

    // info item di tengah
    const body = document.createElement("div");
    body.className = "item-body";

    const titleEl = document.createElement("h3");
    titleEl.className = "item-name";
    titleEl.textContent = name;
    body.appendChild(titleEl);

    if (spicy) {
        const levelEl = document.createElement("p");
        levelEl.className = "item-level";
        levelEl.textContent = spicy;
        body.appendChild(levelEl);
    }

    if (note) {
        const noteEl = document.createElement("p");
        noteEl.className = "item-note";
        noteEl.textContent = note;
        body.appendChild(noteEl);
    }

    article.appendChild(body);

    // harga dan badge jumlah di kanan
    const right = document.createElement("div");
    right.className = "item-right";

    const priceEl = document.createElement("span");
    priceEl.className = "item-price";
    priceEl.textContent = formatRupiah(itemTotal);
    right.appendChild(priceEl);

    const qtyBadge = document.createElement("span");
    qtyBadge.className = "item-qty-badge";
    qtyBadge.textContent = String(qty);
    right.appendChild(qtyBadge);

    article.appendChild(right);

    return { element: article, total: itemTotal };
}

// render daftar pesanan dan ringkasan tagihan
function renderPesanan(payload) {
    const orderList = document.getElementById("orderList");
    const emptyOrder = document.getElementById("emptyOrder");
    const summaryCard = document.getElementById("summaryCard");
    const subtotalVal = document.getElementById("subtotalVal");
    const taxLabel = document.getElementById("taxLabel");
    const taxVal = document.getElementById("taxVal");
    const totalVal = document.getElementById("totalVal");

    if (!orderList) return;
    orderList.innerHTML = "";

    const orders = normalizeOrders(payload);

    if (orders.length === 0) {
        if (emptyOrder) emptyOrder.hidden = false;
        if (summaryCard) summaryCard.hidden = true;
        return;
    }

    if (emptyOrder) emptyOrder.hidden = true;
    if (summaryCard) summaryCard.hidden = false;

    let computedSubtotal = 0;

    orders.forEach((order, index) => {
        const group = document.createElement("section");
        group.className = "order-group";

        // header tiap pesanan: kode, waktu, status
        const header = document.createElement("div");
        header.className = "order-group-header";

        const titleWrap = document.createElement("div");
        titleWrap.className = "order-group-title";

        const codeEl = document.createElement("h3");
        codeEl.className = "order-code";
        codeEl.textContent = order.order_code || `Pesanan ${orders.length - index}`;
        titleWrap.appendChild(codeEl);

        const timeText = formatDateTime(order.created_at);
        if (timeText) {
            const timeEl = document.createElement("span");
            timeEl.className = "order-time";
            timeEl.textContent = timeText;
            titleWrap.appendChild(timeEl);
        }

        header.appendChild(titleWrap);

        if (order.status) {
            const isCancelled = order.status === "cancelled";
            const statusEl = document.createElement("span");
            statusEl.className = `order-status ${isCancelled ? "is-cancelled" : "is-active"}`;
            statusEl.textContent = isCancelled ? "Dibatalkan" : "Diproses";
            header.appendChild(statusEl);
        }

        group.appendChild(header);

        order.items.forEach((item) => {
            const qty = Number(item.quantity ?? item.qty ?? 0);
            if (qty <= 0) return;

            const { element, total } = createItemElement(item);
            computedSubtotal += total;
            group.appendChild(element);
        });

        orderList.appendChild(group);
    });

    const rate = typeof payload?.tax_rate === "number" ? payload.tax_rate : TAX_RATE;
    const subtotal =
        typeof payload?.subtotal === "number" ? payload.subtotal : computedSubtotal;
    const taxAmount =
        typeof payload?.tax_amount === "number"
            ? payload.tax_amount
            : Math.round(subtotal * rate);
    // "total" dari order checkout masih sebelum pajak, jadi selalu
    // hitung ulang agar sama dengan halaman cart (subtotal + pajak).
    const grandTotal = subtotal + taxAmount;

    if (subtotalVal) subtotalVal.textContent = formatRupiah(subtotal);
    if (taxLabel) taxLabel.textContent = `Pajak (${Math.round(rate * 100)}%)`;
    if (taxVal) taxVal.textContent = formatRupiah(taxAmount);
    if (totalVal) totalVal.textContent = formatRupiah(grandTotal);
}

// init halaman
document.addEventListener("DOMContentLoaded", async () => {
    const tableNumber = getTableNumber();
    const paddedTable = padNomor(tableNumber);

    const tableBadge = document.getElementById("tableBadge");
    if (tableBadge) {
        tableBadge.textContent = paddedTable ? `Meja • ${paddedTable}` : "Meja • --";
    }

    const goBackToMenu = () => {
        window.location.href = "main.html";
    };

    document.getElementById("btnBack")?.addEventListener("click", goBackToMenu);
    document.getElementById("btnTambahPesanan")?.addEventListener("click", goBackToMenu);

    // ambil seluruh pesanan dari backend, fallback ke sessionStorage
    let payload = null;

    try {
        payload = await fetchActiveOrders();
    } catch (_) {}

    if (!payload) {
        payload = getStoredLastOrder();
    }

    renderPesanan(payload);
});
