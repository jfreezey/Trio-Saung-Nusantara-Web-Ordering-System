let antrianPollTimer = null;
let selectedSessionId = null;

function formatJam(dateString) {
    if (!dateString) return "-";
    const date = new Date(dateString);
    return (
        new Intl.DateTimeFormat("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone: "Asia/Jakarta"
        })
            .format(date)
            .replace(".", ":") + " WIB"
    );
}

function getActiveItems(sessionDetail) {
    if (!sessionDetail || !Array.isArray(sessionDetail.orders)) return [];
    const result = [];
    sessionDetail.orders.forEach((order) => {
        (order.items || []).forEach((item) => {
            if (Number(item.quantity || 0) > 0) {
                result.push({
                    ...item,
                    order_code: order.order_code,
                    order_created_at: order.created_at
                });
            }
        });
    });
    return result;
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

    sessions.forEach((session) => {
        const card = document.createElement("div");
        card.className = "antrian-card";
        if (session.id === selectedSessionId) card.classList.add("is-selected");

        const mejaNum = padNomor(session.table_number ?? "?");
        const kode = session.session_code || session.id.substring(0, 8).toUpperCase();
        const items = getActiveItems(session);
        const totalQty = items.reduce((acc, it) => acc + Number(it.quantity || 0), 0);
        const waktu = formatJam(session.opened_at);
        const total = formatRupiah(session.total);

        card.innerHTML = `
            <div class="antrian-card-left">
                <span class="antrian-meja-pill">Meja ${mejaNum}</span>
                <div class="antrian-order-info">
                    <p class="antrian-order-code">${kode} • ${waktu}</p>
                    <p class="antrian-order-qty">${totalQty} item</p>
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

    const mejaNum = padNomor(session.table_number ?? "?");
    const kode = session.session_code || session.id.substring(0, 8).toUpperCase();
    const waktu = formatJam(session.opened_at);
    const total = formatRupiah(session.total);
    const items = getActiveItems(session);

    let itemsHtml = "";
    if (items.length === 0) {
        itemsHtml = `<p style="color:#777; padding:8px 0;">Tidak ada item aktif pada sesi ini.</p>`;
    } else {
        items.forEach((item) => {
            const sub = item.subtotal ?? (item.quantity * item.unit_price);
            const spicy = item.spicy_label_snapshot ? ` (${item.spicy_label_snapshot})` : "";
            const notesHtml = item.notes
                ? `<div style="font-size:12px; color:#777; margin-top:2px;">Catatan: ${item.notes}</div>`
                : "";

            itemsHtml += `
                <div class="detail-item-wrapper">
                    <div class="detail-item-info">
                        <div>
                            <span class="item-name">${item.quantity}x ${item.menu_name}${spicy}</span>
                            ${notesHtml}
                        </div>
                        <span class="item-price">${formatRupiah(sub)}</span>
                    </div>
                    <button type="button" class="btn-batalkan" data-id="${item.id}" data-name="${item.menu_name}">Batalkan</button>
                </div>
            `;
        });
    }

    const taxHtml = Number(session.tax_amount || 0) > 0
        ? `
            <div class="detail-item-wrapper" style="border-top:1px dashed #ddd; padding-top:8px; margin-top:8px;">
                <div class="detail-item-info">
                    <span class="item-name">Subtotal</span>
                    <span class="item-price">${formatRupiah(session.subtotal)}</span>
                </div>
            </div>
            <div class="detail-item-wrapper">
                <div class="detail-item-info">
                    <span class="item-name">Pajak (${Math.round(Number(session.tax_rate || 0) * 100)}%)</span>
                    <span class="item-price">${formatRupiah(session.tax_amount)}</span>
                </div>
            </div>
        `
        : "";

    detailContent.innerHTML = `
        <div class="detail-top-header">
            <span class="antrian-meja-pill">Meja ${mejaNum}</span>
            <span class="detail-total-header">${total}</span>
        </div>
        <div class="detail-order-id">${kode} • ${waktu}</div>
        <hr class="detail-separator">

        <h4 class="detail-title">Daftar Pesanan</h4>
        <div class="detail-items-list">
            ${itemsHtml}
            ${taxHtml}
        </div>
    `;

    // event tombol batalkan item -> POST /api/cashier/sessions/{id}/adjustments
    detailContent.querySelectorAll(".btn-batalkan").forEach((btn) => {
        btn.addEventListener("click", async (e) => {
            const itemId = e.currentTarget.getAttribute("data-id");
            const itemName = e.currentTarget.getAttribute("data-name") || "item ini";
            const reason = window.prompt(
                `Masukkan alasan membatalkan "${itemName}" (minimal 3 karakter):`,
                "Stok habis"
            );
            if (reason === null) return;
            if (reason.trim().length < 3) {
                window.alert("Alasan pembatalan minimal 3 karakter.");
                return;
            }

            e.currentTarget.disabled = true;
            try {
                const updated = await adjustCashierSession(session.id, {
                    reason: reason.trim(),
                    items: [{ order_item_id: itemId, new_quantity: 0 }]
                });
                renderDetailAntrian(updated);
                if (antrianPollTimer) clearTimeout(antrianPollTimer);
                await loadAntrian();
            } catch (err) {
                window.alert(err.message || "Gagal membatalkan item.");
                e.currentTarget.disabled = false;
            }
        });
    });
}

// fetch data sesi terbuka beserta rincian itemnya
async function loadAntrian() {
    const errorBox = document.getElementById("antrian-error");
    if (errorBox) errorBox.hidden = true;

    try {
        const summaries = await getOpenCashierSessions();
        const details = await Promise.all(
            (summaries || []).map((s) => getCashierSessionDetails(s.id))
        );

        renderAntrianList(details);

        if (selectedSessionId) {
            const current = details.find((s) => s.id === selectedSessionId);
            if (current) {
                renderDetailAntrian(current);
            } else {
                document.getElementById("antrianEmptyState").hidden = false;
                document.getElementById("antrianDetailContent").hidden = true;
                selectedSessionId = null;
            }
        }
    } catch (err) {
        if (err.status === 401 || err.status === 403) {
            redirectToLogin();
            return;
        }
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
        redirectToLogin();
        return;
    }
    loadAntrian();
});

window.addEventListener("beforeunload", () => {
    if (antrianPollTimer) clearTimeout(antrianPollTimer);
});
