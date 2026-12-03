let antrianPollTimer = null;
let selectedSessionId = null;

// format rupiah
function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

function padNomor(n) {
    return String(n).padStart(2, "0");
}

function formatJam(dateString) {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return date.toLocaleTimeString("id-ID", { hour: '2-digit', minute: '2-digit' }).replace('.', ':') + " WIB";
}

// render bagian kiri
function renderAntrianList(sessions) {
    const grid = document.getElementById("antrianGrid");
    const badge = document.getElementById("antrianCountBadge");
    
    if (!grid) return;

    if (badge) badge.textContent = `${sessions.length} Pesanan Aktif`;
    grid.innerHTML = "";

    if (sessions.length === 0) {
        grid.innerHTML = `<p style="text-align:center; color:#777; padding:20px;">Belum ada pesanan masuk.</p>`;
        return;
    }

    sessions.forEach(session => {
        const card = document.createElement("div");
        card.className = "antrian-card";
        if (session.id === selectedSessionId) card.classList.add("is-selected");

        const mejaNum = padNomor(session.table_number ?? session.table?.table_number ?? "?");
        const orderId = session.order_id || session.id.substring(0, 8).toUpperCase();
        const waktu = formatJam(session.created_at);
        const total = formatRupiah(session.total);
        const jmlItem = (session.items || []).length;

        // render kartu kiri
        card.innerHTML = `
            <div class="antrian-card-left">
                <span class="antrian-meja-pill">Meja ${mejaNum}</span>
                <div class="antrian-order-info">
                    <p class="antrian-order-code">ORD-${orderId} • ${waktu}</p>
                    <p class="antrian-order-qty">${jmlItem} item</p>
                </div>
            </div>
            <div class="antrian-order-price">${total}</div>
        `;

        card.addEventListener("click", () => {
            selectedSessionId = session.id;
            renderAntrianList(sessions); 
            renderDetailAntrian(session);
        });

        grid.appendChild(card);
    });
}

// render detail pesanan (kanan)
function renderDetailAntrian(session) {
    const emptyState = document.getElementById("antrianEmptyState");
    const detailContent = document.getElementById("antrianDetailContent");

    if (!emptyState || !detailContent) return;

    emptyState.hidden = true;
    detailContent.hidden = false;

    const mejaNum = padNomor(session.table_number ?? session.table?.table_number ?? "?");
    const orderId = session.order_id || session.id.substring(0, 8).toUpperCase();
    const waktu = formatJam(session.created_at);
    const total = formatRupiah(session.total);

    let itemsHtml = "";
    (session.items || []).forEach(item => {
        const sub = (item.quantity || 1) * (item.unit_price || item.price || 0);
        // render item dan tombol batal
        itemsHtml += `
            <div class="detail-item-wrapper">
                <div class="detail-item-info">
                    <span class="item-name">${item.quantity || 1}x ${item.menu_name || item.name || "Menu"}</span>
                    <span class="item-price">${formatRupiah(sub)}</span>
                </div>
                <button class="btn-batalkan" data-id="${item.id || ''}">Batalkan</button>
            </div>
        `;
    });

    // render panel kanan
    detailContent.innerHTML = `
        <div class="detail-top-header">
            <span class="antrian-meja-pill">Meja ${mejaNum}</span>
            <span class="detail-total-header">${total}</span>
        </div>
        <div class="detail-order-id">ORD-${orderId} • ${waktu}</div>
        <hr class="detail-separator">
        
        <h4 class="detail-title">Daftar Pesanan</h4>
        <div class="detail-items-list">
            ${itemsHtml}
        </div>
    `;

    // event tombol batal
    detailContent.querySelectorAll('.btn-batalkan').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const itemId = e.target.getAttribute('data-id');
            // dummy aksi batal
            alert(`Fungsi Batalkan item (ID: ${itemId}) belum dihubungkan ke API.`);
        });
    });
}

// fetch data
async function loadAntrian() {
    const errorBox = document.getElementById("antrian-error");
    if (errorBox) errorBox.hidden = true;

    try {
        const data = await getOpenCashierSessions();
        const sessions = data?.sessions || data || [];
        
        const activeSessions = sessions.filter(s => s.status !== "paid");

        renderAntrianList(activeSessions);

        if (selectedSessionId) {
            const current = activeSessions.find(s => s.id === selectedSessionId);
            if (current) {
                renderDetailAntrian(current);
            } else {
                document.getElementById("antrianEmptyState").hidden = false;
                document.getElementById("antrianDetailContent").hidden = true;
                selectedSessionId = null;
            }
        }
    } catch (err) {
        if (errorBox) {
            errorBox.textContent = err.message || "Gagal memuat antrean.";
            errorBox.hidden = false;
        }
    } finally {
        antrianPollTimer = setTimeout(loadAntrian, 5000);
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (!localStorage.getItem("access_token")) {
        if (typeof redirectToLogin === "function") redirectToLogin();
        return;
    }
    loadAntrian();
});

window.addEventListener("beforeunload", () => {
    if (antrianPollTimer) clearTimeout(antrianPollTimer);
});