let lastKnownSessionIds = new Set(); // id sesi terbuka yang sudah diketahui
let pollTimer = null;
let currentSessionId = null;         // sesi yang sedang dibuka modal bayar
let currentPaymentKey = null;        // UUID idempotensi per transaksi bayar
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

// sidebar & logout (dipakai semua halaman kasir)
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

// notifikasi
const notifBadge = document.getElementById("notifBadge");
const notifMeja = document.getElementById("notifMeja");
const notifClose = document.getElementById("notifClose");

function showNotif(tableLabel) {
    if (!notifBadge || !notifMeja) return;
    notifMeja.textContent = `· ${tableLabel}`;
    notifBadge.hidden = false;
}

notifClose?.addEventListener("click", () => {
    if (notifBadge) notifBadge.hidden = true;
});

// render profil
function renderProfile(user) {
    const avatarEl = document.getElementById("profileAvatar");
    const nameEl = document.getElementById("profileName");
    const emailEl = document.getElementById("profileEmail");

    if (!user) return;

    const displayName = user.name || user.full_name || user.username || "Kasir";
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

// render 3 card dari GET /api/cashier/summary
function renderSummary(summary) {
    const elPenjualan = document.getElementById("totalPenjualan");
    const elBelumBayar = document.getElementById("mejaBelumBayar");
    const elTotalOrder = document.getElementById("totalOrder");

    if (elPenjualan) elPenjualan.textContent = formatRupiah(summary?.today_sales || 0);
    if (elBelumBayar) elBelumBayar.textContent = `${summary?.unpaid_tables ?? 0} Meja`;
    if (elTotalOrder) elTotalOrder.textContent = `${summary?.today_orders ?? 0} Pesanan`;
}

// render grid meja dari GET /api/cashier/tables + detail sesi terbuka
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

        // header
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

function renderItemListInto(ulEl, detail, { editable = false } = {}) {
    if (!ulEl) return;
    ulEl.innerHTML = "";

    const items = flattenSessionItems(detail);
    if (items.length === 0) {
        const emptyLi = document.createElement("li");
        emptyLi.innerHTML = `<span style="color:#777;">Semua item sudah dihapus. Klik "Batalkan Sesi" untuk mengosongkan meja.</span><span></span>`;
        ulEl.appendChild(emptyLi);
        return;
    }

    items.forEach((item) => {
        const li = document.createElement("li");
        const spicy = item.spicy_label_snapshot ? ` (${item.spicy_label_snapshot})` : "";
        const sub = item.subtotal ?? (item.unit_price * item.quantity);

        const left = document.createElement("span");
        left.textContent = `${item.quantity}× ${item.menu_name}${spicy}`;

        const right = document.createElement("span");
        right.style.display = "inline-flex";
        right.style.alignItems = "center";
        right.style.gap = "8px";

        const priceSpan = document.createElement("span");
        priceSpan.textContent = formatRupiah(sub);
        right.appendChild(priceSpan);

        if (editable) {
            if (item.quantity > 1) {
                const btnMinus = document.createElement("button");
                btnMinus.type = "button";
                btnMinus.textContent = "−1";
                btnMinus.title = `Kurangi 1 porsi ${item.menu_name}`;
                btnMinus.style.cssText =
                    "padding:2px 8px; font-size:12px; border:1px solid #d5c7b8; background:#fff; color:#5a4634; border-radius:6px; cursor:pointer;";
                btnMinus.addEventListener("click", () =>
                    handleAdjustItemInRincian(detail.id, item, item.quantity - 1)
                );
                right.appendChild(btnMinus);
            }

            const btnDel = document.createElement("button");
            btnDel.type = "button";
            btnDel.textContent = "Hapus";
            btnDel.title = `Hapus ${item.menu_name}`;
            btnDel.style.cssText =
                "padding:2px 8px; font-size:12px; border:1px solid #fca5a5; background:#fee2e2; color:#b42318; border-radius:6px; cursor:pointer;";
            btnDel.addEventListener("click", () =>
                handleAdjustItemInRincian(detail.id, item, 0)
            );
            right.appendChild(btnDel);
        }

        li.appendChild(left);
        li.appendChild(right);
        ulEl.appendChild(li);
    });

    if (Number(detail?.tax_amount || 0) > 0) {
        const pct = Math.round(Number(detail.tax_rate || 0) * 100);
        const liSub = document.createElement("li");
        liSub.innerHTML = `<span>Subtotal</span><span>${formatRupiah(detail.subtotal)}</span>`;
        ulEl.appendChild(liSub);

        const liTax = document.createElement("li");
        liTax.innerHTML = `<span>Pajak (${pct}%)</span><span>${formatRupiah(detail.tax_amount)}</span>`;
        ulEl.appendChild(liTax);
    }
}

// popup modal lihat rincian (bisa kurangi/hapus item untuk konfirmasi sebelum bayar)
const modalRincian = document.getElementById("modalRincian");
const rincianMeja = document.getElementById("rincianMeja");
const rincianItems = document.getElementById("rincianItems");
const rincianTotal = document.getElementById("rincianTotal");
const closeRincianBtn = document.getElementById("closeRincianBtn");
const closeRincianFooter = document.getElementById("closeRincianFooter");
const cancelSessionFromRincianBtn = document.getElementById("cancelSessionFromRincianBtn");
let currentRincianDetail = null;

function refreshRincianModalContent(detail) {
    currentRincianDetail = detail;
    rincianMeja.textContent = `Meja ${padNomor(detail.table_number)}`;
    rincianTotal.textContent = formatRupiah(detail.total);
    renderItemListInto(rincianItems, detail, { editable: true });

    if (cancelSessionFromRincianBtn) {
        const hasActiveItems = flattenSessionItems(detail).length > 0;
        cancelSessionFromRincianBtn.hidden = hasActiveItems;
    }
}

// popup konfirmasi hapus / batalkan sesi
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
        ? `Apakah Anda yakin ingin menghapus ${item.quantity}× ${item.menu_name} dari pesanan?`
        : `Apakah Anda yakin ingin mengurangi ${item.menu_name} dari ${item.quantity}× menjadi ${newQty}×?`;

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

cancelSessionFromRincianBtn?.addEventListener("click", () => {
    if (!currentRincianDetail) return;
    const detailSnapshot = currentRincianDetail;

    openKonfirmasiModal({
        title: "Konfirmasi Batalkan Sesi",
        desc: `Apakah Anda yakin ingin membatalkan seluruh sesi Meja ${padNomor(detailSnapshot.table_number)}?`,
        confirmLabel: "Ya, Batalkan Sesi",
        onConfirm: async () => {
            await cancelCashierSession(detailSnapshot.id, "Sesi dibatalkan oleh kasir");
            closeRincian();
            if (pollTimer) clearTimeout(pollTimer);
            await loadDashboard();
        }
    });
});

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

// popup modal bayar
const modalBayar = document.getElementById("modalBayar");
const bayarMeja = document.getElementById("bayarMeja");
const bayarItems = document.getElementById("bayarItems");
const bayarTotal = document.getElementById("bayarTotal");
const metodeGroup = document.getElementById("metodeGroup");
const cashInputWrap = document.getElementById("cashInputWrap");
const cashReceivedInput = document.getElementById("cashReceivedInput");
const cashChangeDisplay = document.getElementById("cashChangeDisplay");
const confirmBayarBtn = document.getElementById("confirmBayarBtn");
const closeBayarBtn = document.getElementById("closeBayarBtn");
const closeBayarFooter = document.getElementById("closeBayarFooter");

function parseCashInput() {
    const raw = (cashReceivedInput?.value || "").replace(/[^\d]/g, "");
    return raw ? Number(raw) : null;
}

function updateCashUI() {
    const isCash = selectedMetode === "cash";
    if (cashInputWrap) cashInputWrap.hidden = !isCash;
    if (!isCash || !cashChangeDisplay) return;

    const received = parseCashInput();
    if (received === null) {
        cashChangeDisplay.textContent = "Kembalian: Rp 0";
        cashChangeDisplay.style.color = "#5a4634";
    } else if (received < currentTotal) {
        cashChangeDisplay.textContent = `Kurang: ${formatRupiah(currentTotal - received)}`;
        cashChangeDisplay.style.color = "#b42318";
    } else {
        cashChangeDisplay.textContent = `Kembalian: ${formatRupiah(received - currentTotal)}`;
        cashChangeDisplay.style.color = "#1b7a3d";
    }
}

cashReceivedInput?.addEventListener("input", () => {
    const raw = cashReceivedInput.value.replace(/[^\d]/g, "").replace(/^0+(?=\d)/, "");
    cashReceivedInput.value = raw === "" ? "" : Number(raw).toLocaleString("id-ID");
    // Jika nominal berubah, buat payment_key baru agar tidak konflik fingerprint.
    currentPaymentKey = crypto.randomUUID();
    updateCashUI();
});

function openModalBayar(detail) {
    if (!modalBayar || !detail) return;
    currentSessionId = detail.id;
    currentPaymentKey = crypto.randomUUID();
    currentTotal = Number(detail.total || 0);
    selectedMetode = "cash";

    bayarMeja.textContent = `Meja ${padNomor(detail.table_number)}`;
    bayarTotal.textContent = formatRupiah(currentTotal);
    renderItemListInto(bayarItems, detail);

    if (cashReceivedInput) cashReceivedInput.value = "";

    metodeGroup?.querySelectorAll(".metode-btn").forEach((btn) => {
        btn.classList.toggle("is-active", btn.dataset.value === "cash");
    });
    updateCashUI();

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

// pilih metode
metodeGroup?.addEventListener("click", (e) => {
    const btn = e.target.closest(".metode-btn");
    if (!btn) return;
    selectedMetode = btn.dataset.value;
    currentPaymentKey = crypto.randomUUID();

    metodeGroup.querySelectorAll(".metode-btn").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
    });
    updateCashUI();
});

// konfirmasi bayar
confirmBayarBtn?.addEventListener("click", async () => {
    if (!currentSessionId) return;

    const payload = {
        payment_key: currentPaymentKey || crypto.randomUUID(),
        payment_method: selectedMetode
    };

    if (selectedMetode === "cash") {
        const cashReceived = parseCashInput();
        if (cashReceived === null) {
            showError("Masukkan nominal uang diterima untuk pembayaran tunai.");
            cashReceivedInput?.focus();
            return;
        }
        if (cashReceived < currentTotal) {
            showError(`Uang diterima kurang dari total tagihan (${formatRupiah(currentTotal)}).`);
            cashReceivedInput?.focus();
            return;
        }
        payload.cash_received = cashReceived;
    }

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

// load dashboard kasir (khusus halaman cashier.html yang memiliki #mejaGrid)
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

        // deteksi sesi baru untuk notifikasi
        const newTables = openTables.filter((t) => !lastKnownSessionIds.has(t.open_session_id));
        if (newTables.length > 0 && lastKnownSessionIds.size > 0) {
            const newest = newTables[newTables.length - 1];
            showNotif(`Meja ${padNomor(newest.table_number)}`);
        }
        lastKnownSessionIds = new Set(openTables.map((t) => t.open_session_id));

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
    }
});

window.addEventListener("beforeunload", () => {
    if (pollTimer) clearTimeout(pollTimer);
});
