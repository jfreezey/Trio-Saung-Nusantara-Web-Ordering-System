let allMenus = [];
let allCategories = [];
let currentSearch = "";
let currentKategori = "semua";

function formatRupiah(value) {
    return `Rp ${Number(value || 0).toLocaleString("id-ID")}`;
}

// tombol filter kategori
function renderCategoryFilter() {
    const container = document.getElementById("categoryFilter");
    if (!container) return;

    const categories = [{ id: "semua", name: "Semua" }, ...allCategories];

    container.innerHTML = "";
    categories.forEach(cat => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.category = cat.id;
        btn.className = cat.id === currentKategori ? "filter-active" : "filter-btn";
        btn.textContent = cat.name;

        btn.addEventListener("click", () => {
            currentKategori = cat.id;
            renderCategoryFilter();
            renderMenuGrid();
        });

        container.appendChild(btn);
    });
}

// tampilan menu
function renderMenuGrid() {
    const grid = document.getElementById("menuGrid");
    if (!grid) return;

    // filtering data
    const filteredMenus = allMenus.filter(menu => {
        const matchSearch = menu.name.toLowerCase().includes(currentSearch.toLowerCase());

        // cek kategori berdasarkan id dari /categories
        const matchKategori = currentKategori === "semua" || menu.category_id === currentKategori;

        return matchSearch && matchKategori;
    });

    if (filteredMenus.length === 0) {
        grid.innerHTML = `<p style="grid-column: 1/-1; text-align:center; color:var(--light-brown); padding: 20px;">Menu tidak ditemukan.</p>`;
        return;
    }

    grid.innerHTML = "";

    filteredMenus.forEach(menu => {
        // cek status
        const isAvailable = menu.is_available !== false && menu.status !== "habis";
        
        // ambil gambar menu
        const imgSrc = menu.image_url ? apiImageUrl(menu.image_url) : "";
        const imgTag = imgSrc
            ? `<img src="${imgSrc}" alt="${menu.name}" class="menu-card-img">`
            : `<div class="menu-card-img" aria-hidden="true"></div>`;

        const card = document.createElement("div");
        card.className = `menu-card ${isAvailable ? '' : 'is-habis'}`;

        card.innerHTML = `
            <div class="menu-card-left">
                ${imgTag}
                <div class="menu-card-info">
                    <h4 class="menu-card-name">${menu.name}</h4>
                    <p class="menu-card-price">${formatRupiah(menu.price)}</p>
                </div>
            </div>
            <button class="btn-toggle-status ${isAvailable ? 'tersedia' : 'habis'}" data-id="${menu.id}">
                ${isAvailable ? 'Tersedia' : 'Habis'}
            </button>
        `;

        // button tersedia
        const btnToggle = card.querySelector(".btn-toggle-status");
        btnToggle.addEventListener("click", () => toggleStatusMenu(menu.id, !isAvailable));

        grid.appendChild(card);
    });
}

// ubah status di database
async function toggleStatusMenu(menuId, newStatus) {
    try {
        const payload = { is_available: newStatus }; 
        
        await apiRequest(`/menus/${menuId}/availability`, {
            method: "PATCH", 
            auth: true,
            body: JSON.stringify(payload)
        });

        // update state
        const menuIndex = allMenus.findIndex(m => m.id === menuId);
        if (menuIndex !== -1) {
            allMenus[menuIndex].is_available = newStatus;
            renderMenuGrid();
        }
    } catch (err) {
        alert(err.message || "Gagal mengubah status menu.");
    }
}

// fetch data dari API
async function loadMenus() {
    try {
        // Mengambil data menu
        const data = await apiRequest("/menus", { auth: true }).then(r => r.data ?? r);
        allMenus = Array.isArray(data) ? data : (data.menus || []);
        renderMenuGrid();
    } catch (err) {
        alert(err.message || "Gagal memuat daftar menu.");
    }
}

// fetch data kategori untuk tombol filter
async function loadCategories() {
    try {
        const data = await apiRequest("/categories").then(r => r.data ?? r);
        allCategories = Array.isArray(data) ? data : (data.categories || []);
        renderCategoryFilter();
    } catch (err) {
        alert(err.message || "Gagal memuat daftar kategori.");
    }
}

document.addEventListener("DOMContentLoaded", () => {
    if (!localStorage.getItem("access_token")) {
        if (typeof redirectToLogin === "function") redirectToLogin();
        return;
    }

    loadCategories();
    loadMenus();

    // Event Search Bar
    const searchInput = document.getElementById("menuSearch");
    const clearBtn = document.querySelector(".clear");
    
    if (searchInput) {
        searchInput.addEventListener("input", (e) => {
            currentSearch = e.target.value;
            if (clearBtn) clearBtn.hidden = !currentSearch;
            renderMenuGrid();
        });
    }

    if (clearBtn) {
        clearBtn.addEventListener("click", () => {
            searchInput.value = "";
            currentSearch = "";
            clearBtn.hidden = true;
            renderMenuGrid();
        });
    }
});