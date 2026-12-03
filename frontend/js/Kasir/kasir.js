let pollTimer = null;
let orderPollTimer = null;           // polling notifikasi pesanan baru
let currentSessionId = null;         // sesi yang sedang dibuka modal bayar
let currentPaymentKey = null;        // uuid idempotensi per transaksi bayar
let currentTotal = 0;                // total tagihan yang sedang diproses
let selectedMetode = "cash";         // metode bayar yang dipilih

function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function padNomor(n) {
    const str = String(n ?? "").trim();
    return /^\d+$/.test(str) ? str.padStart(2, "0") : str;
}

function redirectToLogin() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("tsn_current_user");
    window.location.href = "/frontend/index.html";
}

function flattenSessionItems(detail) {
    if (!detail || !Array.isArray(detail.orders)) return [];
    const items = [];
    detail.orders.forEach((order) => {
        (order.items || []).forEach((item) => {
            if (Number(item.quantity || 0) > 0) {
                items.push({
                    ...item,
                    order_id: order.id,
                    order_code: order.order_code
                });
            }
        });
    });
    return items;
}

// pesan error
function showError(msg) {
    const box = document.getElementById("cashier-error");
    if (!box) return;
    box.textContent = msg;
    box.hidden = false;
}

function clearError() {
    const box = document.getElementById("cashier-error");
    if (!box) return;
    box.textContent = "";
    box.hidden = true;
}

// sidebar & logout
const burgerToggle = document.getElementById("burgerToggle");
const tabBar = document.querySelector(".tab-bar");

if (burgerToggle) {
    burgerToggle.addEventListener("click", (e) => {
        e.stopPropagation();
        if (window.innerWidth > 992) {
            document.body.classList.toggle("sidebar-closed");
        } else {
            document.body.classList.toggle("sidebar-open");
        }
    });
}

const logoutButton = document.querySelector(".btn-logout");
if (logoutButton) {
    logoutButton.addEventListener("click", () => {
        localStorage.removeItem("access_token");
        localStorage.removeItem("tsn_current_user");
        localStorage.removeItem("trioSaungSession");
        window.location.href = "/frontend/index.html";
    });
}

document.addEventListener("click", (e) => {
    if (
        window.innerWidth <= 992 &&
        document.body.classList.contains("sidebar-open") &&
        tabBar &&
        burgerToggle &&
        !tabBar.contains(e.target) &&
        !burgerToggle.contains(e.target)
    ) {
        document.body.classList.remove("sidebar-open");
    }
});

// notifikasi pesanan baru
const notifBadge = document.getElementById("notifBadge");
const notifMeja = document.getElementById("notifMeja");
const notifText = document.getElementById("notifText");
const notifClose = document.getElementById("notifClose");

const NOTIF_DISPLAY_MS = 3500;  // lama tiap notifikasi tampil
const NOTIF_GAP_MS = 300;       // jeda sebelum notifikasi berikutnya
const NOTIF_EXIT_MS = 260;      // durasi animasi keluar

let notifQueue = [];            // antrean label meja yang menunggu ditampilkan
let notifActive = false;
let notifTimer = null;
let notifExitTimer = null;

// waktu server terakhir untuk polling pesanan baru
let lastOrderServerTime = null;
// id pesanan yang sudah pernah memicu notifikasi (cegah notifikasi berulang)
const notifiedOrderIds = new Set();

function enqueueNotif(tableLabel) {
    notifQueue.push(tableLabel);
    if (!notifActive) showNextNotif();
}

function showNextNotif() {
    if (!notifBadge || !notifMeja) return;

    if (notifQueue.length === 0) {
        notifActive = false;
        return;
    }

    const label = notifQueue.shift();
    notifActive = true;

    notifMeja.textContent = `· ${label}`;
    if (notifText) notifText.textContent = "Pesanan Baru Masuk!";

    notifBadge.hidden = false;
    notifBadge.classList.remove("is-leaving");
    // mulai ulang animasi masuk
    notifBadge.classList.remove("is-entering");
    void notifBadge.offsetWidth;
    notifBadge.classList.add("is-entering");

    clearTimeout(notifTimer);
    notifTimer = setTimeout(() => hideNotif(false), NOTIF_DISPLAY_MS);
}

function hideNotif(clearQueue) {
    if (!notifBadge) return;

    if (clearQueue) notifQueue = [];
    clearTimeout(notifTimer);
    clearTimeout(notifExitTimer);

    notifBadge.classList.remove("is-entering");
    notifBadge.classList.add("is-leaving");

    notifExitTimer = setTimeout(() => {
        notifBadge.hidden = true;
        notifBadge.classList.remove("is-leaving");
        notifActive = false;

        if (notifQueue.length > 0) {
            setTimeout(showNextNotif, NOTIF_GAP_MS);
        }
    }, NOTIF_EXIT_MS);
}

notifClose?.addEventListener("click", () => hideNotif(true));

// Pantau pesanan baru lewat /cashier/orders/new.
// Panggilan pertama hanya dipakai sebagai baseline (pesanan lama tidak
// memicu notifikasi), panggilan berikutnya memunculkan notifikasi meja.
async function pollNewOrders() {
    if (typeof getNewOrders !== "function") return;

    try {
        const data = await getNewOrders(lastOrderServerTime);
        const serverTime = data?.server_time || null;
        const orders = Array.isArray(data?.orders) ? data.orders : [];

        if (lastOrderServerTime) {
            const seenTables = new Set();
            orders.forEach((order) => {
                // cegah notifikasi ganda: satu pesanan hanya diberitakan sekali
                if (!order?.id || notifiedOrderIds.has(order.id)) return;
                notifiedOrderIds.add(order.id);

                const tableNumber = order.table_number ?? order.table?.table_number;
                const key = String(tableNumber ?? order.session_id ?? order.order_code);

                // satu notifikasi per meja pada satu batch
                if (seenTables.has(key)) return;
                seenTables.add(key);

                enqueueNotif(`Meja ${padNomor(tableNumber ?? "?")}`);
            });
        }

        if (serverTime) lastOrderServerTime = serverTime;
    } catch (_) {
        // polling berikutnya akan mencoba lagi
    }
}

// render profil
function renderProfile(user) {
    const avatarEl = document.getElementById("profileAvatar");
    const nameEl = document.getElementById("profileName");
    const emailEl = document.getElementById("profileEmail");

    if (!user) return;

    const displayName = user.name || user.full_name || user.username || "";
    if (nameEl) nameEl.textContent = displayName;
    if (emailEl) emailEl.textContent = user.email || "";

    if (avatarEl) {
        const initials = displayName
            .trim()
            .split(/\s+/)
            .map((w) => w[0])
            .slice(0, 2)
            .join("")
            .toUpperCase();
        avatarEl.textContent = initials || "K";
        avatarEl.classList.add("has-initials");
    }
}

// render 3 card ringkasan
function renderSummary(summary) {
    const elPenjualan = document.getElementById("totalPenjualan");
    const elBelumBayar = document.getElementById("mejaBelumBayar");
    const elTotalOrder = document.getElementById("totalOrder");

    if (elPenjualan) elPenjualan.textContent = formatRupiah(summary?.today_sales || 0);
    if (elBelumBayar) elBelumBayar.textContent = `${summary?.unpaid_tables ?? 0} Meja`;
    if (elTotalOrder) elTotalOrder.textContent = `${summary?.today_orders ?? 0} Pesanan`;
}

// render grid meja
function renderMejaGrid(tables, sessionDetailsById) {
    const grid = document.getElementById("mejaGrid");
    if (!grid) return;

    grid.innerHTML = "";

    if (!tables || tables.length === 0) {
        grid.innerHTML = `<p class="meja-kosong">Belum ada meja aktif di database.</p>`;
        return;
    }

    tables.forEach((table) => {
        const mejaNum = padNomor(table.table_number);
        const label = `Meja ${mejaNum}`;
        const detail = table.open_session_id ? sessionDetailsById.get(table.open_session_id) : null;
        const items = flattenSessionItems(detail);
        const hasOpen = Boolean(table.has_open_session && detail);

        const card = document.createElement("div");
        card.className = "meja-card";

        // header card
        const header = document.createElement("div");
        header.className = "meja-card-header";

        const title = document.createElement("h3");
        title.textContent = label;
        header.appendChild(title);

        const badge = document.createElement("span");
        if (hasOpen) {
            badge.className = "badge-aktif";
            badge.textContent = `${table.active_orders || detail.orders?.length || 1} Pesanan Aktif`;
        } else {
            badge.className = "badge-tersedia";
            badge.textContent = "Tersedia";
        }
        header.appendChild(badge);
        card.appendChild(header);

        if (!hasOpen) {
            const empty = document.createElement("p");
            empty.className = "meja-kosong";
            empty.textContent = "Tidak ada pesanan aktif saat ini.";
            card.appendChild(empty);
        } else {
            const itemsWrap = document.createElement("div");
            itemsWrap.className = "meja-items-wrap";

            items.forEach((item) => {
                const row = document.createElement("div");
                row.className = "meja-item-row";

                const nama = document.createElement("span");
                nama.className = "meja-item-name";
                const spicy = item.spicy_label_snapshot ? ` (${item.spicy_label_snapshot})` : "";
                nama.textContent = `${item.quantity}x ${item.menu_name}${spicy}`;
                row.appendChild(nama);

                const harga = document.createElement("span");
                harga.className = "meja-item-price";
                harga.textContent = formatRupiah(item.subtotal ?? (item.unit_price * item.quantity));
                row.appendChild(harga);

                itemsWrap.appendChild(row);
            });

            if (Number(detail.tax_amount || 0) > 0) {
                const pct = Math.round(Number(detail.tax_rate || 0) * 100);
                const taxRow = document.createElement("div");
                taxRow.className = "meja-item-row";
                taxRow.innerHTML = `<span class="meja-item-name">Pajak (${pct}%)</span><span class="meja-item-price">${formatRupiah(detail.tax_amount)}</span>`;
                itemsWrap.appendChild(taxRow);
            }

            card.appendChild(itemsWrap);

            const tagihan = Number(detail.total ?? table.total ?? 0);
            const tagihanRow = document.createElement("div");
            tagihanRow.className = "meja-tagihan";
            tagihanRow.innerHTML = `<span>Tagihan</span><strong>${formatRupiah(tagihan)}</strong>`;
            card.appendChild(tagihanRow);

            const btnGroup = document.createElement("div");
            btnGroup.className = "meja-btn-group";

            const btnLihat = document.createElement("button");
            btnLihat.className = "btn-lihat";
            btnLihat.textContent = "Lihat Rincian";
            btnLihat.addEventListener("click", () => openModalRincian(detail));
            btnGroup.appendChild(btnLihat);

            const btnBayar = document.createElement("button");
            btnBayar.className = "btn-proses-bayar";
            btnBayar.textContent = "Proses Bayar";
            btnBayar.addEventListener("click", () => openModalBayar(detail));
            btnGroup.appendChild(btnBayar);

            card.appendChild(btnGroup);
        }

        grid.appendChild(card);
    });
}

// render daftar item ke dalam modal
function renderItemListInto(ulEl, detail, { editable = false } = {}) {
    if (!ulEl) return;
    ulEl.innerHTML = "";

    const items = flattenSessionItems(detail);
    if (items.length === 0) {
        const emptyLi = document.createElement("li");
        emptyLi.style.justifyContent = "center";
        emptyLi.innerHTML = `<span style="color:var(--light-brown); font-style:italic;">Semua item sudah dihapus.</span>`;
        ulEl.appendChild(emptyLi);
        return;
    }

    items.forEach((item) => {
        const li = document.createElement("li");
        const spicy = item.spicy_label_snapshot ? ` (${item.spicy_label_snapshot})` : "";
        const sub = item.subtotal ?? (item.unit_price * item.quantity);

        // kiri: nama menu dan jumlah
        const left = document.createElement("div");
        left.className = "item-info-left";
        left.textContent = `${item.quantity}x ${item.menu_name}${spicy}`;

        // kanan: harga dan tombol batalkan
        const right = document.createElement("div");
        right.className = "item-info-right";

        const priceSpan = document.createElement("span");
        priceSpan.className = "item-price";
        priceSpan.textContent = formatRupiah(sub);
        right.appendChild(priceSpan);

        if (editable) {
            const btnDel = document.createElement("button");
            btnDel.type = "button";
            btnDel.className = "btn-batalkan-item";
            btnDel.textContent = "Batalkan";
            btnDel.addEventListener("click", () =>
                handleAdjustItemInRincian(detail.id, item, 0)
            );
            right.appendChild(btnDel);
        }

        li.appendChild(left);
        li.appendChild(right);
        ulEl.appendChild(li);
    });
}

// popup modal lihat rincian
const modalRincian = document.getElementById("modalRincian");
const rincianMeja = document.getElementById("rincianMeja");
const rincianItems = document.getElementById("rincianItems");
const rincianTotal = document.getElementById("rincianTotal");
const closeRincianBtn = document.getElementById("closeRincianBtn");
const closeRincianFooter = document.getElementById("closeRincianFooter");
const lanjutBayarFromRincianBtn = document.getElementById("lanjutBayarFromRincianBtn");
let currentRincianDetail = null;

function refreshRincianModalContent(detail) {
    currentRincianDetail = detail;
    rincianMeja.textContent = `Meja ${padNomor(detail.table_number)}`;
    rincianTotal.textContent = formatRupiah(detail.total);
    renderItemListInto(rincianItems, detail, { editable: true });

    const hasItems = flattenSessionItems(detail).length > 0;
    if (lanjutBayarFromRincianBtn) {
        lanjutBayarFromRincianBtn.disabled = !hasItems;
    }
}

lanjutBayarFromRincianBtn?.addEventListener("click", () => {
    if (!currentRincianDetail) return;
    const detailSnapshot = currentRincianDetail;
    closeRincian();
    openModalBayar(detailSnapshot);
});

// popup konfirmasi hapus item
const modalKonfirmasiHapus = document.getElementById("modalKonfirmasiHapus");
const konfirmasiHapusTitle = document.getElementById("konfirmasiHapusTitle");
const konfirmasiHapusDesc = document.getElementById("konfirmasiHapusDesc");
const konfirmasiHapusError = document.getElementById("konfirmasiHapusError");
const closeKonfirmasiHapusBtn = document.getElementById("closeKonfirmasiHapusBtn");
const batalKonfirmasiHapusBtn = document.getElementById("batalKonfirmasiHapusBtn");
const yaKonfirmasiHapusBtn = document.getElementById("yaKonfirmasiHapusBtn");
let pendingConfirmAction = null;

function openKonfirmasiModal({ title, desc, confirmLabel, onConfirm }) {
    if (!modalKonfirmasiHapus) return;
    pendingConfirmAction = onConfirm;
    if (konfirmasiHapusTitle) konfirmasiHapusTitle.textContent = title;
    if (konfirmasiHapusDesc) konfirmasiHapusDesc.textContent = desc;
    if (konfirmasiHapusError) {
        konfirmasiHapusError.textContent = "";
        konfirmasiHapusError.hidden = true;
    }
    if (yaKonfirmasiHapusBtn) {
        yaKonfirmasiHapusBtn.disabled = false;
        yaKonfirmasiHapusBtn.textContent = confirmLabel || "Ya, Hapus";
    }
    modalKonfirmasiHapus.classList.add("is-open");
    modalKonfirmasiHapus.setAttribute("aria-hidden", "false");
}

function closeKonfirmasiModal() {
    if (!modalKonfirmasiHapus) return;
    modalKonfirmasiHapus.classList.remove("is-open");
    modalKonfirmasiHapus.setAttribute("aria-hidden", "true");
    pendingConfirmAction = null;
}

closeKonfirmasiHapusBtn?.addEventListener("click", closeKonfirmasiModal);
batalKonfirmasiHapusBtn?.addEventListener("click", closeKonfirmasiModal);
modalKonfirmasiHapus?.addEventListener("click", (e) => {
    if (e.target === modalKonfirmasiHapus) closeKonfirmasiModal();
});

yaKonfirmasiHapusBtn?.addEventListener("click", async () => {
    if (!pendingConfirmAction) return;
    if (konfirmasiHapusError) konfirmasiHapusError.hidden = true;
    const prevText = yaKonfirmasiHapusBtn.textContent;
    yaKonfirmasiHapusBtn.disabled = true;
    yaKonfirmasiHapusBtn.textContent = "Memproses...";

    try {
        await pendingConfirmAction();
        closeKonfirmasiModal();
    } catch (err) {
        if (konfirmasiHapusError) {
            konfirmasiHapusError.textContent = err.message || "Gagal memproses perubahan.";
            konfirmasiHapusError.hidden = false;
        }
        yaKonfirmasiHapusBtn.disabled = false;
        yaKonfirmasiHapusBtn.textContent = prevText;
    }
});

function handleAdjustItemInRincian(sessionId, item, newQty) {
    const isDeleteAll = newQty === 0;
    const desc = isDeleteAll
        ? `Apakah Anda yakin ingin menghapus ${item.quantity}x ${item.menu_name} dari pesanan?`
        : `Apakah Anda yakin ingin mengurangi ${item.menu_name} dari ${item.quantity}x menjadi ${newQty}x?`;

    openKonfirmasiModal({
        title: isDeleteAll ? "Konfirmasi Hapus Pesanan" : "Konfirmasi Kurangi Pesanan",
        desc,
        confirmLabel: isDeleteAll ? "Ya, Hapus" : "Ya, Kurangi",
        onConfirm: async () => {
            const updated = await adjustCashierSession(sessionId, {
                reason: isDeleteAll
                    ? "Dihapus oleh kasir saat konfirmasi rincian"
                    : "Dikurangi oleh kasir saat konfirmasi rincian",
                items: [{ order_item_id: item.id, new_quantity: newQty }]
            });
            refreshRincianModalContent(updated);
            if (pollTimer) clearTimeout(pollTimer);
            await loadDashboard();
        }
    });
}

function openModalRincian(detail) {
    if (!modalRincian || !detail) return;
    refreshRincianModalContent(detail);
    modalRincian.classList.add("is-open");
    modalRincian.setAttribute("aria-hidden", "false");
}

function closeRincian() {
    if (!modalRincian) return;
    modalRincian.classList.remove("is-open");
    modalRincian.setAttribute("aria-hidden", "true");
    currentRincianDetail = null;
}

closeRincianBtn?.addEventListener("click", closeRincian);
closeRincianFooter?.addEventListener("click", closeRincian);
modalRincian?.addEventListener("click", (e) => {
    if (e.target === modalRincian) closeRincian();
});

// popup modal bayar
const modalBayar = document.getElementById("modalBayar");
const bayarMeja = document.getElementById("bayarMeja");
const bayarItems = document.getElementById("bayarItems");
const bayarTotal = document.getElementById("bayarTotal");
const metodeGroup = document.getElementById("metodeGroup");
const confirmBayarBtn = document.getElementById("confirmBayarBtn");
const closeBayarBtn = document.getElementById("closeBayarBtn");
const closeBayarFooter = document.getElementById("closeBayarFooter");

function openModalBayar(detail) {
    if (!modalBayar || !detail) return;
    currentSessionId = detail.id;
    currentPaymentKey = crypto.randomUUID();
    currentTotal = Number(detail.total || 0);
    selectedMetode = "cash";

    bayarMeja.textContent = `Meja ${padNomor(detail.table_number)}`;
    bayarTotal.textContent = formatRupiah(currentTotal);
    renderItemListInto(bayarItems, detail);

    metodeGroup?.querySelectorAll(".metode-btn").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.value === "cash");
    });

    modalBayar.classList.add("is-open");
    modalBayar.setAttribute("aria-hidden", "false");
}

function closeBayar() {
    if (!modalBayar) return;
    modalBayar.classList.remove("is-open");
    modalBayar.setAttribute("aria-hidden", "true");
    currentSessionId = null;
    currentPaymentKey = null;
}

closeBayarBtn?.addEventListener("click", closeBayar);
closeBayarFooter?.addEventListener("click", closeBayar);
modalBayar?.addEventListener("click", (e) => {
    if (e.target === modalBayar) closeBayar();
});

// pilih metode pembayaran
metodeGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest(".metode-btn");
    if (!btn) return;
    selectedMetode = btn.dataset.value;
    currentPaymentKey = crypto.randomUUID();

    metodeGroup.querySelectorAll(".metode-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
    });
});

// konfirmasi bayar
confirmBayarBtn?.addEventListener("click", async () => {
    if (!currentSessionId) return;

    const payload = {
        payment_key: currentPaymentKey || crypto.randomUUID(),
        payment_method: selectedMetode
    };

    currentPaymentKey = payload.payment_key;
    clearError();
    confirmBayarBtn.disabled = true;
    confirmBayarBtn.textContent = "Memproses...";

    try {
        await postCashierPayment(currentSessionId, payload);
        closeBayar();
        await loadDashboard();
    } catch (err) {
        showError(err.message || "Gagal memproses pembayaran.");
        if (err.status && err.status < 500 && err.status !== 409) {
            currentPaymentKey = crypto.randomUUID();
        }
    } finally {
        confirmBayarBtn.disabled = false;
        confirmBayarBtn.textContent = "Bayar";
    }
});

// load dashboard kasir
async function loadDashboard() {
    clearError();
    try {
        const [summary, tables] = await Promise.all([
            getCashierSummary(),
            getCashierTables()
        ]);

        const openTables = (tables || []).filter((t) => t.has_open_session && t.open_session_id);
        const detailEntries = await Promise.all(
            openTables.map(async (t) => {
                const detail = await getCashierSessionDetails(t.open_session_id);
                return [t.open_session_id, detail];
            })
        );
        const sessionDetailsById = new Map(detailEntries);

        renderSummary(summary);
        renderMejaGrid(tables, sessionDetailsById);
    } catch (err) {
        if (err.status === 401 || err.status === 403) {
            redirectToLogin();
            return;
        }
        showError(err.message || "Gagal memuat data kasir.");
    } finally {
        if (document.getElementById("mejaGrid")) {
            pollTimer = setTimeout(loadDashboard, 5000);
        }
    }
}

// init
document.addEventListener("DOMContentLoaded", async () => {
    if (!localStorage.getItem("access_token")) {
        redirectToLogin();
        return;
    }

    try {
        const user = await getCurrentUser();
        localStorage.setItem("tsn_current_user", JSON.stringify(user));
        renderProfile(user);
    } catch (err) {
        if (err.status === 401 || err.status === 403) {
            redirectToLogin();
            return;
        }
    }

    if (document.getElementById("mejaGrid")) {
        await loadDashboard();
        // baseline: pesanan yang sudah ada tidak memicu notifikasi
        await pollNewOrders();
        orderPollTimer = setInterval(pollNewOrders, 5000);
    }
});

window.addEventListener("beforeunload", () => {
    if (pollTimer) clearTimeout(pollTimer);
    if (orderPollTimer) clearInterval(orderPollTimer);
    clearTimeout(notifTimer);
    clearTimeout(notifExitTimer);
});