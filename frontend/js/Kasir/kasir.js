// logic terima pesanan, bayar
let lastServerTime = null;
let pollTimer = null;
const displayedOrders = new Map();

function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function showCashierError(message) {
    const errorBox = document.getElementById("cashier-error");

    if (errorBox) {
        errorBox.textContent = message;
        errorBox.hidden = false;
    } else {
        console.error(message);
    }
}

function clearCashierError() {
    const errorBox = document.getElementById("cashier-error");

    if (errorBox) {
        errorBox.textContent = "";
        errorBox.hidden = true;
    }
}

function renderNewOrders(orders = []) {
    const orderList = document.getElementById("order-list");

    if (!orderList) {
        showCashierError("Elemen #order-list tidak ditemukan di dashboard.html.");
        return;
    }

    // Simpan pesanan yang pernah diterima agar tidak hilang pada polling berikutnya.
    for (const order of orders) {
        const key = order.id || order.order_code;
        if (key) displayedOrders.set(key, order);
    }

    orderList.replaceChildren();

    if (displayedOrders.size === 0) {
        orderList.textContent = "Belum ada pesanan baru.";
        return;
    }

    for (const order of displayedOrders.values()) {
        const card = document.createElement("article");
        card.className = "order-card";

        const title = document.createElement("h3");
        title.textContent = order.order_code || "Pesanan baru";
        card.appendChild(title);

        const tableNumber =
            order.table_number ||
            order.tableNumber ||
            order.table?.table_number ||
            "-";

        const createdAt = order.created_at
            ? new Date(order.created_at).toLocaleString("id-ID", {
                  timeZone: "Asia/Jakarta"
              })
            : "";

        const details = document.createElement("p");
        details.textContent =
            `Meja ${tableNumber}` +
            (createdAt ? ` · ${createdAt}` : "") +
            ` · ${formatRupiah(order.total)}`;
        card.appendChild(details);

        if (Array.isArray(order.items) && order.items.length > 0) {
            const itemList = document.createElement("ul");

            for (const item of order.items) {
                const row = document.createElement("li");
                const name = item.menu_name || item.name || "Menu";
                const quantity = item.quantity || 0;
                const notes = item.notes ? ` — Catatan: ${item.notes}` : "";

                row.textContent = `${name} × ${quantity}${notes}`;
                itemList.appendChild(row);
            }

            card.appendChild(itemList);
        }

        orderList.appendChild(card);
    }
}

function redirectToLogin() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("tsn_current_user");
    window.location.href = "/frontend/index.html";
}

async function pollNewOrders() {
    try {
        clearCashierError();

        const result = await getNewOrders(lastServerTime);

        if (result.server_time) {
            lastServerTime = result.server_time;
        }

        renderNewOrders(result.orders || []);
    } catch (error) {
        if (error.status === 401 || error.status === 403) {
            redirectToLogin();
            return;
        }

        showCashierError(error.message || "Gagal mengambil pesanan baru.");
    } finally {
        pollTimer = window.setTimeout(pollNewOrders, 5000);
    }
}

document.addEventListener("DOMContentLoaded", async () => {
    try {
        await getCurrentUser();
        await pollNewOrders();
    } catch (error) {
        if (error.status === 401 || error.status === 403) {
            redirectToLogin();
            return;
        }

        showCashierError(error.message || "Gagal memuat akun kasir.");
        pollTimer = window.setTimeout(pollNewOrders, 5000);
    }
});

window.addEventListener("beforeunload", () => {
    if (pollTimer) {
        window.clearTimeout(pollTimer);
    }
});