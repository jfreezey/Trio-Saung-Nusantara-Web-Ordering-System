let lastKnownIds = new Set();   // id sesi yang sudah diketahui
let pollTimer = null;
let currentSessionId = null;    // sesi yang sedang dibuka modal
let currentTotal = 0;           // total tagihan yang sedang diproses
let selectedMetode = "cash";    // metode bayar yang dipilih


function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function padNomor(n) {
    return String(n).padStart(2, "0");
}

function redirectToLogin() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("tsn_current_user");
    window.location.href = "/frontend/index.html";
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

document.addEventListener("click", (e) => {
    // logout button
    const logoutButton = document.querySelector(".btn-logout");
    if (logoutButton) {
        logoutButton.addEventListener("click", () => {
            localStorage.removeItem("trioSaungSession");
            window.location.href = "/frontend/index.html";
        });
    }
    
    if (
        window.innerWidth <= 992 &&
        document.body.classList.contains("sidebar-open") &&
        !tabBar.contains(e.target) &&
        !burgerToggle.contains(e.target)
    ) {
        document.body.classList.remove("sidebar-open");
    }
});

// notifikasi
const notifBadge = document.getElementById("notifBadge");
const notifMeja  = document.getElementById("notifMeja");
const notifClose = document.getElementById("notifClose");

function showNotif(tableLabel) {
    notifMeja.textContent = `· ${tableLabel}`;
    notifBadge.hidden = false;
}

notifClose?.addEventListener("click", () => {
    notifBadge.hidden = true;
});

// render profil
function renderProfile(user) {
    const avatarEl = document.getElementById("profileAvatar");
    const nameEl   = document.getElementById("profileName");
    const emailEl  = document.getElementById("profileEmail");

    if (!user) return;

    if (nameEl) nameEl.textContent = user.full_name || user.username || "Kasir";
    if (emailEl) emailEl.textContent = user.email || "";

    if (avatarEl) {
        // Tampilkan inisial
        const initials = (user.full_name || user.username || "K")
            .split(" ")
            .map(w => w[0])
            .slice(0, 2)
            .join("")
            .toUpperCase();
        avatarEl.textContent = initials;
        avatarEl.classList.add("has-initials");
    }
}

// render 3 card
function renderSummary(sessions) {
    const penjualan = sessions
        .filter(s => s.status === "paid")
        .reduce((acc, s) => acc + Number(s.total || 0), 0);

    const belumBayar = sessions.filter(s => s.status !== "paid").length;
    const totalOrder = sessions.length;

    const elPenjualan   = document.getElementById("totalPenjualan");
    const elBelumBayar  = document.getElementById("mejaBelumBayar");
    const elTotalOrder  = document.getElementById("totalOrder");

    if (elPenjualan)  elPenjualan.textContent  = formatRupiah(penjualan);
    if (elBelumBayar) elBelumBayar.textContent = `${belumBayar} Meja`;
    if (elTotalOrder) elTotalOrder.textContent  = `${totalOrder} Pesanan`;
}

// render meja
function renderMejaGrid(sessions) {
    const grid = document.getElementById("mejaGrid");
    if (!grid) return;

    grid.innerHTML = "";

    // Kelompokkan berdasarkan nomor meja
    const byTable = new Map();
    sessions.forEach(s => {
        const key = s.table_number ?? s.table?.table_number ?? "?";
        if (!byTable.has(key)) byTable.set(key, []);
        byTable.get(key).push(s);
    });

    // meja yang aktif
    const usedTables = Array.from(byTable.keys()).sort((a, b) => Number(a) - Number(b));
    const totalSlot = Math.max(usedTables.length, 6);
    const allTables = [];
    for (let i = 1; i <= totalSlot; i++) {
        allTables.push(i);
    }

    allTables.forEach(num => {
        const mejaNum = padNomor(num);
        const label   = `Meja ${mejaNum}`;
        const sesiMeja = byTable.get(num) || byTable.get(mejaNum) || [];

        const card = document.createElement("div");
        card.className = "meja-card";

        // header
        const header = document.createElement("div");
        header.className = "meja-card-header";

        const title = document.createElement("h3");
        title.textContent = label;
        header.appendChild(title);

        if (sesiMeja.length > 0) {
            const badge = document.createElement("span");
            badge.className = "badge-aktif";
            badge.textContent = `${sesiMeja.length} Pesanan Aktif`;
            header.appendChild(badge);
        } else {
            const badge = document.createElement("span");
            badge.className = "badge-tersedia";
            badge.textContent = "Tersedia";
            header.appendChild(badge);
        }
        card.appendChild(header);

        if (sesiMeja.length === 0) {
            // kosong
            const empty = document.createElement("p");
            empty.className = "meja-kosong";
            empty.textContent = "Tidak ada pesanan aktif saat ini.";
            card.appendChild(empty);
        } else {
            // isi daftar item
            const itemsWrap = document.createElement("div");
            itemsWrap.className = "meja-items-wrap";

            // ambil semua item dari semua sesi di meja ini
            const allItems = sesiMeja.flatMap(s => s.items || []);
            allItems.forEach(item => {
                const row = document.createElement("div");
                row.className = "meja-item-row";

                const nama = document.createElement("span");
                nama.className = "meja-item-name";
                const qty = item.quantity || 1;
                const name = item.menu_name || item.name || "Menu";
                nama.textContent = `${qty}x ${name}`;
                row.appendChild(nama);

                const harga = document.createElement("span");
                harga.className = "meja-item-price";
                harga.textContent = formatRupiah((item.unit_price || item.price || 0) * qty);
                row.appendChild(harga);

                itemsWrap.appendChild(row);
            });
            card.appendChild(itemsWrap);

            // total tagihan
            const tagihan = sesiMeja.reduce((acc, s) => acc + Number(s.total || 0), 0);
            const tagihanRow = document.createElement("div");
            tagihanRow.className = "meja-tagihan";
            tagihanRow.innerHTML = `<span>Tagihan</span><strong>${formatRupiah(tagihan)}</strong>`;
            card.appendChild(tagihanRow);

            // tombol aksi (pakai sesi pertama yang belum bayar)
            const aktifSesi = sesiMeja.find(s => s.status !== "paid") || sesiMeja[0];
            const btnGroup = document.createElement("div");
            btnGroup.className = "meja-btn-group";

            const btnLihat = document.createElement("button");
            btnLihat.className = "btn-lihat";
            btnLihat.textContent = "Lihat Rincian";
            btnLihat.addEventListener("click", () => openModalRincian(aktifSesi));
            btnGroup.appendChild(btnLihat);

            const btnBayar = document.createElement("button");
            btnBayar.className = "btn-proses-bayar";
            btnBayar.textContent = "Proses Bayar";
            btnBayar.addEventListener("click", () => openModalBayar(aktifSesi));
            btnGroup.appendChild(btnBayar);

            card.appendChild(btnGroup);
        }

        grid.appendChild(card);
    });
}

// popup modal lihat rincian
const modalRincian   = document.getElementById("modalRincian");
const rincianMeja    = document.getElementById("rincianMeja");
const rincianItems   = document.getElementById("rincianItems");
const rincianTotal   = document.getElementById("rincianTotal");
const closeRincianBtn    = document.getElementById("closeRincianBtn");
const closeRincianFooter = document.getElementById("closeRincianFooter");

function openModalRincian(session) {
    if (!session) return;

    rincianMeja.textContent = `Meja ${padNomor(session.table_number ?? session.table?.table_number ?? "")}`;
    rincianTotal.textContent = formatRupiah(session.total);

    rincianItems.innerHTML = "";
    (session.items || []).forEach(item => {
        const li = document.createElement("li");
        const name = item.menu_name || item.name || "Menu";
        const qty  = item.quantity || 1;
        const sub  = (item.unit_price || item.price || 0) * qty;
        li.innerHTML = `<span>${qty}× ${name}</span><span>${formatRupiah(sub)}</span>`;
        rincianItems.appendChild(li);
    });

    modalRincian.classList.add("is-open");
    modalRincian.setAttribute("aria-hidden", "false");
}

function closeRincian() {
    modalRincian.classList.remove("is-open");
    modalRincian.setAttribute("aria-hidden", "true");
}

closeRincianBtn?.addEventListener("click", closeRincian);
closeRincianFooter?.addEventListener("click", closeRincian);

// popup modal bayar
const modalBayar       = document.getElementById("modalBayar");
const bayarMeja        = document.getElementById("bayarMeja");
const bayarItems       = document.getElementById("bayarItems");
const bayarTotal       = document.getElementById("bayarTotal");
const metodeGroup      = document.getElementById("metodeGroup");
const confirmBayarBtn  = document.getElementById("confirmBayarBtn");
const closeBayarBtn    = document.getElementById("closeBayarBtn");
const closeBayarFooter = document.getElementById("closeBayarFooter");

function openModalBayar(session) {
    if (!session) return;
    currentSessionId = session.id;
    currentTotal     = Number(session.total || 0);
    selectedMetode   = "cash";

    bayarMeja.textContent  = `Meja ${padNomor(session.table_number ?? session.table?.table_number ?? "")}`;
    bayarTotal.textContent = formatRupiah(currentTotal);

    bayarItems.innerHTML = "";
    (session.items || []).forEach(item => {
        const li = document.createElement("li");
        const name = item.menu_name || item.name || "Menu";
        const qty  = item.quantity || 1;
        const sub  = (item.unit_price || item.price || 0) * qty;
        li.innerHTML = `<span>${qty}× ${name}</span><span>${formatRupiah(sub)}</span>`;
        bayarItems.appendChild(li);
    });

    // reset metode ke Tunai
    metodeGroup?.querySelectorAll(".metode-btn").forEach(btn => {
        btn.classList.toggle("is-active", btn.dataset.value === "cash");
    });

    modalBayar.classList.add("is-open");
    modalBayar.setAttribute("aria-hidden", "false");
}

function closeBayar() {
    modalBayar.classList.remove("is-open");
    modalBayar.setAttribute("aria-hidden", "true");
    currentSessionId = null;
}

closeBayarBtn?.addEventListener("click", closeBayar);
closeBayarFooter?.addEventListener("click", closeBayar);

// pilih metode
metodeGroup?.addEventListener("click", e => {
    const btn = e.target.closest(".metode-btn");
    if (!btn) return;
    selectedMetode = btn.dataset.value;

    metodeGroup.querySelectorAll(".metode-btn").forEach(b => {
        b.classList.toggle("is-active", b === btn);
    });
});

// konfirmasi bayar
confirmBayarBtn?.addEventListener("click", async () => {
    if (!currentSessionId) return;

    confirmBayarBtn.disabled = true;
    confirmBayarBtn.textContent = "Memproses...";

    const payload = {
        payment_method: selectedMetode
    };

    try {
        await postPayment(currentSessionId, payload);
        closeBayar();
        // refresh segera
        await loadSessions();
    } catch (err) {
        showError(err.message || "Gagal memproses pembayaran.");
    } finally {
        confirmBayarBtn.disabled = false;
        confirmBayarBtn.textContent = "Bayar";
    }
});

// load sesi kasir
async function loadSessions() {
    clearError();
    try {
        const data = await getOpenCashierSessions();   // GET /api/cashier/sessions
        const sessions = data?.sessions || data || [];

        // deteksi sesi baru untuk notifikasi
        const newOnes = sessions.filter(s => !lastKnownIds.has(s.id));
        if (newOnes.length > 0 && lastKnownIds.size > 0) {
            // ada pesanan baru (bukan load pertama)
            const newest = newOnes[newOnes.length - 1];
            const tLabel = `Meja ${padNomor(newest.table_number ?? newest.table?.table_number ?? "")}`;
            showNotif(tLabel);
        }
        sessions.forEach(s => lastKnownIds.add(s.id));

        renderSummary(sessions);
        renderMejaGrid(sessions.filter(s => s.status !== "paid"));
    } catch (err) {
        if (err.status === 401 || err.status === 403) {
            redirectToLogin();
            return;
        }
        showError(err.message || "Gagal memuat sesi kasir.");
    } finally {
        pollTimer = setTimeout(loadSessions, 5000);
    }
}


// GET /api/cashier/sessions  — daftar sesi yang belum lunas
async function getOpenCashierSessions() {
    return apiRequest("/cashier/sessions", { auth: true }).then(r => r.data ?? r);
}

// POST /api/cashier/sessions/{id}/payment
async function postPayment(sessionId, payload) {
    return apiRequest(`/cashier/sessions/${sessionId}/payment`, {
        method: "POST",
        auth: true,
        body: JSON.stringify(payload)
    }).then(r => r.data ?? r);
}

// init
document.addEventListener("DOMContentLoaded", async () => {
    try {
        const user = await getCurrentUser();
        renderProfile(user);
    } catch {
        // profil gagal dimuat, tetap lanjut
    }

    await loadSessions();
});

window.addEventListener("beforeunload", () => {
    if (pollTimer) clearTimeout(pollTimer);
});