document.addEventListener('DOMContentLoaded', async () => {
    const cartListEl = document.getElementById('cart-items-list');
    if (!cartListEl) return;

    const summaryCardEl = document.getElementById('ringkasan');
    const checkoutDockEl = document.getElementById('checkout-dock');
    const subtotalEl = document.getElementById('summary-subtotal');
    const taxEl = document.getElementById('summary-tax');
    const grandTotalEl = document.getElementById('summary-grand-total');
    const checkoutBtn = document.getElementById('checkout-btn');
    const checkoutOverlay = document.getElementById('checkout-overlay');
    const successScreen = document.getElementById('order-success-screen');
    const successTableBadge = document.getElementById('success-table-badge');
    const backBtn = document.getElementById('cart-back-btn');

    // Tarif pajak default (12%) bila server belum/tidak mengirimkannya
    const DEFAULT_TAX_RATE = 0.12;

    let taxRate = DEFAULT_TAX_RATE;
    let cart = window.TSNCartStore.load();
    let expandedItemId = null;

    function formatRupiah(angka) {
        return 'Rp ' + Math.round(Number(angka)).toLocaleString('id-ID');
    }

    // 1. Tampilkan Nomor Meja di Topbar & sinkronkan tarif pajak dari server
    async function initTableAndTax() {
        const token = sessionStorage.getItem('tsn_customer_token');
        if (token && typeof getCustomerTable === 'function') {
            try {
                const tableData = await getCustomerTable(token);
                if (tableData?.table_number != null) {
                    sessionStorage.setItem('tsn_table_number', String(tableData.table_number));
                }
                if (tableData?.tax_rate != null) {
                    const serverRate = Number(tableData.tax_rate);
                    if (Number.isFinite(serverRate) && serverRate > 0) {
                        taxRate = serverRate;
                    }
                }
            } catch (err) {
                if (err?.status === 401) {
                    sessionStorage.removeItem('tsn_customer_token');
                    sessionStorage.removeItem('tsn_table_number');
                }
            }
        }

        const tableBadge = document.getElementById('table-badge');
        if (!tableBadge) return;

        const activeTable = sessionStorage.getItem('tsn_table_number') || '';
        if (!activeTable) {
            tableBadge.textContent = 'Meja • --';
            tableBadge.dataset.table = '';
            return;
        }
        const formattedNumber = /^\d+$/.test(activeTable)
            ? activeTable.padStart(2, '0')
            : activeTable.toUpperCase();

        tableBadge.textContent = `Meja • ${formattedNumber}`;
        tableBadge.dataset.table = formattedNumber;
    }

    // 2. Hitung & Render Subtotal, Pajak (dari server), dan Total Akhir
    function updateTotals() {
        const items = Object.values(cart);
        const subtotal = items.reduce((sum, item) => sum + (item.price * item.qty), 0);
        const tax = Math.round(subtotal * taxRate);
        const grandTotal = subtotal + tax;

        if (subtotalEl) subtotalEl.textContent = formatRupiah(subtotal);
        if (taxEl) taxEl.textContent = formatRupiah(tax);
        if (grandTotalEl) grandTotalEl.textContent = formatRupiah(grandTotal);
    }

    // 3. Render Daftar Item di Keranjang
    function renderCartItems() {
        window.TSNCartStore.save(cart);
        const items = Object.values(cart);

        if (items.length === 0) {
            cartListEl.innerHTML = `
                <div class="empty-cart-box">
                    <p>Keranjang pesananmu masih kosong.</p>
                    <a href="main.html" class="empty-cart-link">Lihat Daftar Menu</a>
                </div>
            `;
            if (summaryCardEl) summaryCardEl.style.display = 'none';
            if (checkoutDockEl) checkoutDockEl.style.display = 'none';
            return;
        }

        if (summaryCardEl) summaryCardEl.style.display = 'flex';
        if (checkoutDockEl) checkoutDockEl.style.display = 'flex';

        cartListEl.innerHTML = items.map(item => {
            const isExpanded = expandedItemId === item.id;
            const stateClass = isExpanded ? 'is-expanded' : 'is-collapsed';
            const itemSubtotal = item.price * item.qty;

            return `
                <article class="cart-item-row" data-id="${item.id}">
                    <div class="cart-item-thumb">
                        ${item.image ? `<img src="${item.image}" alt="${item.name}">` : ''}
                    </div>
                    <div class="cart-item-details">
                        <div class="cart-item-top">
                            <h2 class="cart-item-title">${item.name}</h2>
                            <span class="cart-item-price">${formatRupiah(itemSubtotal)}</span>
                        </div>
                        ${item.spicyLevel ? `<p class="cart-item-spicy">${item.spicyLevel}</p>` : ''}
                        ${item.note ? `<p class="cart-item-note">${item.note}</p>` : ''}
                        <div class="cart-item-bottom">
                            <button type="button" class="cart-edit-btn" data-id="${item.id}">Edit</button>
                            <div class="qty-stepper ${stateClass}" data-id="${item.id}">
                                <button type="button" class="step-btn step-minus" aria-label="Kurangi jumlah">
                                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14"/></svg>
                                </button>
                                <span class="step-count">${item.qty}</span>
                                <button type="button" class="step-btn step-plus" aria-label="Tambah jumlah">
                                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                                </button>
                            </div>
                        </div>
                    </div>
                </article>
            `;
        }).join('');

        updateTotals();
    }

    function collapseAllSteppers() {
        if (!expandedItemId) return;
        expandedItemId = null;
        document.querySelectorAll('.qty-stepper.is-expanded').forEach(stepper => {
            stepper.classList.remove('is-expanded');
            stepper.classList.add('is-collapsed');
        });
    }

    // 4. Interaksi Tombol Edit & Stepper Kuantitas di Keranjang
    if (cartListEl) {
        cartListEl.addEventListener('click', (e) => {
            // klik edit -> tampilan detail
            const editBtn = e.target.closest('.cart-edit-btn');
            if (editBtn) {
                const id = editBtn.dataset.id;
                const item = cart[id];
                if (!item) return;

                sessionStorage.setItem('tsn_return_url', window.location.href);
                sessionStorage.setItem('tsn_selected_menu', JSON.stringify({
                    id: item.id,
                    name: item.name,
                    price: item.price,
                    description: item.description || '',
                    hasSpicyLevel: Boolean(item.spicyLevel),
                    images: item.image ? [item.image] : []
                }));

                window.location.href = `detail.html?id=${encodeURIComponent(id)}`;
                return;
            }

            // Klik Stepper (+ / - / badge angka)
            const stepper = e.target.closest('.qty-stepper');
            if (!stepper) return;

            const id = stepper.dataset.id;
            if (!cart[id]) return;

            if (stepper.classList.contains('is-collapsed')) {
                expandedItemId = id;
                renderCartItems();
                return;
            }

            if (e.target.closest('.step-plus')) {
                cart[id].qty += 1;
                expandedItemId = id;
                sessionStorage.removeItem('tsn_checkout_key');
                renderCartItems();
                return;
            }

            if (e.target.closest('.step-minus')) {
                cart[id].qty -= 1;
                if (cart[id].qty <= 0) {
                    delete cart[id];
                    expandedItemId = null;
                } else {
                    expandedItemId = id;
                }
                sessionStorage.removeItem('tsn_checkout_key');
                renderCartItems();
            }
        });
    }

    window.addEventListener('scroll', collapseAllSteppers, { passive: true });
    document.addEventListener('pointerdown', (e) => {
        if (expandedItemId && !e.target.closest('.qty-stepper')) {
            collapseAllSteppers();
        }
    });

    // 5. Tombol Checkout Pesanan
    if (checkoutBtn) {
        checkoutBtn.addEventListener("click", async () => {
            const items = Object.values(cart);
            if (items.length === 0 || checkoutBtn.disabled) return;

            const errorEl = document.getElementById("checkout-error");
            if (errorEl) {
                errorEl.textContent = "";
                errorEl.hidden = true;
            }

            const token = sessionStorage.getItem("tsn_customer_token");
            if (!token) {
                if (errorEl) {
                    errorEl.textContent = "Sesi meja berakhir. Silakan scan ulang QR.";
                    errorEl.hidden = false;
                }
                return;
            }

            let checkoutKey = sessionStorage.getItem("tsn_checkout_key");
            if (!checkoutKey) {
                checkoutKey = crypto.randomUUID();
                sessionStorage.setItem("tsn_checkout_key", checkoutKey);
            }

            const payload = {
                checkout_key: checkoutKey,
                items: items.map(item => ({
                    menu_id: item.id,
                    quantity: item.qty,
                    spicy_level_code: ({ "Tidak Pedas": "none", "Sedang": "medium", "Pedas": "hot" })[item.spicyLevel] || null,
                    notes: [
                        item.spicyLevel ? `Pedas: ${item.spicyLevel}` : "",
                        item.note || ""
                    ].filter(Boolean).join(" | ") || null
                }))
            };

            const buttonText = checkoutBtn.querySelector(".btn-text");

            checkoutBtn.disabled = true;
            checkoutBtn.classList.add("is-loading");

            if (buttonText) buttonText.textContent = "Memproses Pesanan...";

            if (checkoutOverlay) {
                checkoutOverlay.classList.add("is-visible");
                checkoutOverlay.setAttribute("aria-hidden", "false");
            }

            try {
                const order = await createCustomerOrder(token, payload);

                sessionStorage.removeItem("tsn_checkout_key");
                
                sessionStorage.setItem("tsn_last_order", JSON.stringify(order)); 

                window.TSNCartStore.save({});
                cart = {};

                const activeTable = sessionStorage.getItem("tsn_table_number") || "--";
                const formattedTable = /^\d+$/.test(activeTable) ? activeTable.padStart(2, "0") : activeTable.toUpperCase();

                if (successTableBadge) {
                    successTableBadge.textContent = `Meja • ${formattedTable}`;
                }

                if (checkoutOverlay) {
                    checkoutOverlay.classList.remove("is-visible");
                    checkoutOverlay.setAttribute("aria-hidden", "true");
                }

                // tampilan checklist
                if (successScreen) {
                    successScreen.classList.add("is-active");
                    successScreen.setAttribute("aria-hidden", "false");
                }
            } catch (error) {
                if (checkoutOverlay) {
                    checkoutOverlay.classList.remove("is-visible");
                    checkoutOverlay.setAttribute("aria-hidden", "true");
                }

                if (errorEl) {
                    errorEl.textContent = error.message || "Pesanan gagal dikirim.";
                    errorEl.hidden = false;
                }

                if (error.status && error.status < 500) {
                    sessionStorage.removeItem("tsn_checkout_key");
                }
            } finally {
                checkoutBtn.disabled = false;
                checkoutBtn.classList.remove("is-loading");
                if (buttonText) buttonText.textContent = "Checkout Pesanan";
            }
        });
    }

    if (backBtn) {
        backBtn.addEventListener('click', (e) => {
            e.preventDefault();
            if (document.referrer && !document.referrer.includes('cart.html') && !document.referrer.includes('detail.html')) {
                window.location.href = document.referrer;
            } else {
                window.location.href = 'main.html';
            }
        });
    }

    await initTableAndTax();
    cart = window.TSNCartStore.load();
    renderCartItems();
});

window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
        window.location.reload();
    }
});