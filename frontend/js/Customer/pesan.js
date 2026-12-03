const TAX_RATE = 0.12;

function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function padNomor(n) {
    const str = String(n ?? "").trim();
    return /^\d+$/.test(str) ? str.padStart(2, "0") : str;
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

// ambil pesanan dari sessionStorage tsn_last_order
function getStoredLastOrder() {
    try {
        const raw = sessionStorage.getItem("tsn_last_order");
        if (!raw) return null;
        const parsed = JSON.parse(raw);

        if (Array.isArray(parsed)) {
            return { items: parsed };
        }
        if (parsed && typeof parsed === "object") {
            return {
                items: parsed.items || parsed.order_items || [],
                subtotal: parsed.subtotal,
                tax_amount: parsed.tax_amount,
                tax_rate: parsed.tax_rate,
                total: parsed.total
            };
        }
    } catch (_) {}
    return null;
}

// ambil pesanan dari backend jika fungsi api tersedia
async function fetchActiveOrders() {
    const token = sessionStorage.getItem("tsn_customer_token");
    const params = new URLSearchParams(window.location.search);
    const orderId = params.get("id");

    // cek endpoint sesi meja atau detail order jika tersedia di api.js
    if (typeof getCustomerOrders === "function" && token) {
        const res = await getCustomerOrders(token);
        const data = res?.data ?? res;
        if (data) return data;
    }

    if (typeof getCustomerOrderDetail === "function" && orderId) {
        const res = await getCustomerOrderDetail(orderId, token);
        const data = res?.data ?? res;
        if (data) return data;
    }

    return null;
}

// normalisasi daftar item dari struktur api maupun sessionStorage
function normalizeItems(payload) {
    if (!payload) return [];

    // jika format sesi berisi array orders
    if (Array.isArray(payload.orders)) {
        const list = [];
        payload.orders.forEach((order) => {
            (order.items || []).forEach((item) => {
                if (Number(item.quantity ?? item.qty ?? 0) > 0) {
                    list.push(item);
                }
            });
        });
        return list;
    }

    if (Array.isArray(payload.items)) return payload.items;
    if (Array.isArray(payload)) return payload;
    return [];
}

// render daftar item dan ringkasan tagihan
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

    const items = normalizeItems(payload);

    if (items.length === 0) {
        if (emptyOrder) emptyOrder.hidden = false;
        if (summaryCard) summaryCard.hidden = true;
        return;
    }

    if (emptyOrder) emptyOrder.hidden = true;
    if (summaryCard) summaryCard.hidden = false;

    let computedSubtotal = 0;

    items.forEach((item) => {
        const qty = Number(item.quantity ?? item.qty ?? 1);
        const unitPrice = Number(item.unit_price ?? item.price ?? 0);
        const itemTotal = Number(item.subtotal ?? (unitPrice * qty));
        computedSubtotal += itemTotal;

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
        orderList.appendChild(article);
    });

    const rate = typeof payload?.tax_rate === "number" ? payload.tax_rate : TAX_RATE;
    const subtotal = typeof payload?.subtotal === "number" ? payload.subtotal : computedSubtotal;
    const taxAmount = typeof payload?.tax_amount === "number"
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

    // ambil data dari backend dulu, fallback ke tsn_last_order di sessionStorage
    try {
        const apiData = await fetchActiveOrders();
        if (apiData && normalizeItems(apiData).length > 0) {
            renderPesanan(apiData);
            return;
        }
    } catch (_) {}

    const storedOrder = getStoredLastOrder();
    renderPesanan(storedOrder);
});