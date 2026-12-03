document.addEventListener("DOMContentLoaded", () => {
    const PAGE_SIZE = 8;

    let allTransactions = [];
    let filteredTransactions = [];
    let currentPage = 1;

    const searchInput = document.getElementById("trxSearch");
    const clearSearchBtn = document.getElementById("clearTrxSearch");
    const methodFilter = document.getElementById("methodFilter");
    const tableBody = document.getElementById("riwayatTableBody");
    const pageSummaryEl = document.getElementById("pageSummary");
    const pageControlsEl = document.getElementById("pageControls");

    if (!tableBody) return;

    const toDateStrWIB = (dateObj) =>
        new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta" }).format(dateObj);

    const formatDateTime = (iso) => {
        if (!iso) return "-";
        const dt = new Date(iso);
        const tgl = new Intl.DateTimeFormat("id-ID", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            timeZone: "Asia/Jakarta"
        }).format(dt);
        const jam = new Intl.DateTimeFormat("id-ID", {
            hour: "2-digit",
            minute: "2-digit",
            hour12: false,
            timeZone: "Asia/Jakarta"
        })
            .format(dt)
            .replace(":", ".");
        return `${tgl} • ${jam}`;
    };

    const formatMethodLabel = (method) => {
        const key = (method || "").toLowerCase();
        if (key === "qris") return "QRIS";
        if (key === "debit_card" || key === "credit_card" || key === "debit") return "Debit / CC";
        if (key === "cash") return "Tunai";
        return method ? method.toUpperCase() : "-";
    };

    function applyFilters() {
        const q = (searchInput?.value || "").trim().toLowerCase();
        const method = (methodFilter?.value || "").toLowerCase();

        filteredTransactions = allTransactions.filter((trx) => {
            const code = (trx.receipt_number || "").toLowerCase();
            const matchSearch = !q || code.includes(q);

            const trxMethod = (trx.payment_method || "").toLowerCase();
            const matchMethod =
                !method ||
                trxMethod === method ||
                (method === "debit" && (trxMethod === "debit_card" || trxMethod === "credit_card"));

            return matchSearch && matchMethod;
        });

        currentPage = 1;
        renderTable();
    }

    function renderTable() {
        const totalItems = filteredTransactions.length;
        const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
        if (currentPage > totalPages) currentPage = totalPages;

        const startIdx = (currentPage - 1) * PAGE_SIZE;
        const pageRows = filteredTransactions.slice(startIdx, startIdx + PAGE_SIZE);

        if (pageRows.length === 0) {
            tableBody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align:center; padding:24px; color:#777;">
                        Belum ada riwayat transaksi yang sesuai filter.
                    </td>
                </tr>
            `;
        } else {
            tableBody.innerHTML = pageRows
                .map((trx) => {
                    const meja = trx.table_number ? `Meja ${padNomor(trx.table_number)}` : "Takeaway";
                    return `
                        <tr>
                            <td>${formatDateTime(trx.paid_at)}</td>
                            <td>${trx.receipt_number || "-"}</td>
                            <td>${meja}</td>
                            <td>${formatMethodLabel(trx.payment_method)}</td>
                            <td>${formatRupiah(trx.total_amount)}</td>
                            <td>
                                <button type="button" class="btn-cetak" data-session-id="${trx.session_id}">
                                    <span class="print" aria-hidden="true"></span>
                                    <span>Cetak Struk</span>
                                </button>
                            </td>
                        </tr>
                    `;
                })
                .join("");
        }

        renderPagination(totalPages);
    }

    function renderPagination(totalPages) {
        if (pageSummaryEl) {
            pageSummaryEl.textContent = `Halaman ${currentPage} dari ${totalPages}`;
        }
        if (!pageControlsEl) return;

        let html = `<button type="button" class="page-nav-btn" data-page="${currentPage - 1}" ${
            currentPage === 1 ? "disabled" : ""
        }>&lt; Prev</button>`;

        for (let p = 1; p <= totalPages; p++) {
            const show = p === 1 || p === totalPages || Math.abs(p - currentPage) <= 1;
            if (show) {
                html += `<button type="button" class="page-btn ${
                    p === currentPage ? "is-active" : ""
                }" data-page="${p}">${p}</button>`;
            } else if (p === 2 && currentPage > 3) {
                html += `<span class="page-ellipsis">...</span>`;
            } else if (p === totalPages - 1 && currentPage < totalPages - 2) {
                html += `<span class="page-ellipsis">...</span>`;
            }
        }

        html += `<button type="button" class="page-nav-btn" data-page="${currentPage + 1}" ${
            currentPage === totalPages ? "disabled" : ""
        }>Next &gt;</button>`;

        pageControlsEl.innerHTML = html;
    }

    async function printReceipt(sessionId) {
        try {
            const r = await getCashierReceipt(sessionId);
            const itemsHtml = (r.items || [])
                .map((it) => {
                    const spicy = it.spicy_label_snapshot ? ` (${it.spicy_label_snapshot})` : "";
                    const note = it.notes ? `<div style="font-size:11px;color:#555;">${it.notes}</div>` : "";
                    return `
                        <tr>
                            <td>${it.quantity}x ${it.menu_name}${spicy}${note}</td>
                            <td style="text-align:right;">${formatRupiah(it.subtotal)}</td>
                        </tr>
                    `;
                })
                .join("");

            const taxRow = Number(r.tax_amount || 0) > 0
                ? `<tr><td>Subtotal</td><td style="text-align:right;">${formatRupiah(r.subtotal)}</td></tr>
                   <tr><td>Pajak (${Math.round(Number(r.tax_rate || 0) * 100)}%)</td><td style="text-align:right;">${formatRupiah(r.tax_amount)}</td></tr>`
                : "";

            const cashRows = r.payment_method === "cash" && r.cash_received != null
                ? `<tr><td>Tunai</td><td style="text-align:right;">${formatRupiah(r.cash_received)}</td></tr>
                   <tr><td>Kembalian</td><td style="text-align:right;">${formatRupiah(r.change)}</td></tr>`
                : "";

            const win = window.open("", "_blank", "width=380,height=600");
            if (!win) {
                window.alert("Pop-up diblokir browser. Izinkan pop-up untuk mencetak struk.");
                return;
            }
            win.document.write(`
                <!DOCTYPE html>
                <html lang="id">
                <head>
                    <meta charset="UTF-8">
                    <title>Struk ${r.receipt_number}</title>
                    <style>
                        body { font-family: monospace; width: 300px; margin: 16px auto; color: #111; }
                        h2 { text-align: center; margin: 0 0 4px; font-size: 16px; }
                        .meta { font-size: 12px; margin-bottom: 10px; border-bottom: 1px dashed #333; padding-bottom: 8px; }
                        table { width: 100%; border-collapse: collapse; font-size: 12px; }
                        td { padding: 3px 0; vertical-align: top; }
                        .total { border-top: 1px dashed #333; font-weight: bold; font-size: 13px; }
                        .footer { text-align: center; margin-top: 14px; font-size: 11px; }
                    </style>
                </head>
                <body>
                    <h2>${r.restaurant || "Trio Saung Nusantara"}</h2>
                    <div class="meta">
                        <div>No: ${r.receipt_number}</div>
                        <div>Waktu: ${formatDateTime(r.paid_at)}</div>
                        <div>Meja: ${r.table_number ? `Meja ${padNomor(r.table_number)}` : "Takeaway"}</div>
                        <div>Kasir: ${r.cashier_name || "-"}</div>
                        <div>Metode: ${formatMethodLabel(r.payment_method)}</div>
                    </div>
                    <table>
                        ${itemsHtml}
                        ${taxRow}
                        <tr class="total">
                            <td>TOTAL</td>
                            <td style="text-align:right;">${formatRupiah(r.total)}</td>
                        </tr>
                        ${cashRows}
                    </table>
                    <div class="footer">Terima kasih telah berkunjung!</div>
                    <script>window.onload = function () { window.print(); };</script>
                </body>
                </html>
            `);
            win.document.close();
        } catch (err) {
            window.alert(err.message || "Gagal mengambil data struk.");
        }
    }

    async function loadTransactions() {
        try {
            const end = new Date();
            const start = new Date();
            start.setDate(end.getDate() - 30);

            const data = await getCashierTransactions({
                dateFrom: toDateStrWIB(start),
                dateTo: toDateStrWIB(end),
                limit: 100,
                offset: 0
            });
            allTransactions = data?.items || [];
            applyFilters();
        } catch (err) {
            if (err.status === 401 || err.status === 403) {
                redirectToLogin();
                return;
            }
            tableBody.innerHTML = `
                <tr>
                    <td colspan="6" style="text-align:center; padding:24px; color:#b42318;">
                        ${err.message || "Gagal memuat riwayat transaksi."}
                    </td>
                </tr>
            `;
        }
    }

    if (searchInput && clearSearchBtn) {
        searchInput.addEventListener("input", () => {
            clearSearchBtn.hidden = searchInput.value.length === 0;
            applyFilters();
        });
        clearSearchBtn.addEventListener("click", () => {
            searchInput.value = "";
            clearSearchBtn.hidden = true;
            applyFilters();
        });
    }

    if (methodFilter) {
        methodFilter.addEventListener("change", applyFilters);
    }

    if (pageControlsEl) {
        pageControlsEl.addEventListener("click", (e) => {
            const btn = e.target.closest("button[data-page]");
            if (!btn || btn.disabled) return;
            currentPage = Number(btn.dataset.page);
            renderTable();
        });
    }

    tableBody.addEventListener("click", (e) => {
        const btn = e.target.closest(".btn-cetak");
        if (!btn) return;
        const sessionId = btn.dataset.sessionId;
        if (sessionId) printReceipt(sessionId);
    });

    if (!localStorage.getItem("access_token")) {
        redirectToLogin();
        return;
    }

    loadTransactions();
});
