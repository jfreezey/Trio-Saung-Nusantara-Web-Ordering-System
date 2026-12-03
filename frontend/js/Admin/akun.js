document.addEventListener("DOMContentLoaded", async () => {
    // elemen profil kartu akun di sidebar kiri
    const profileTitleEl = document.querySelector(".acc-card h3");
    const profileEmailEl = document.querySelector(".acc-card p");

    // elemen badan tabel akun
    const akunTableBody = document.getElementById("isi-tabel-akun");
    if (!akunTableBody) return;

    function syncSidebarProfile(user) {
        if (profileTitleEl) {
            profileTitleEl.textContent = user?.name || "Admin Saung";
        }
        if (profileEmailEl) {
            profileEmailEl.textContent = user?.email || "admin@saung.com";
        }
    }

    function escapeHtml(text) {
        return String(text ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    // render baris tabel daftar akun (3 kolom: email, peran, status)
    function renderAkunTable(data) {
        akunTableBody.innerHTML = "";

        if (!data || data.length === 0) {
            akunTableBody.innerHTML = `
                <tr>
                    <td colspan="3" class="empty-state">
                        Belum ada akun pengguna yang terdaftar di database.
                    </td>
                </tr>
            `;
            return;
        }

        data.forEach((akun) => {
            const rawRole = (akun.role || "cashier").toLowerCase();
            const roleClass = rawRole === "admin" ? "admin" : "kasir";
            const roleLabel = rawRole === "admin" ? "Admin" : "Kasir";
            const isActive = akun.is_active ?? akun.isActive ?? false;

            const statusHTML = isActive
                ? `<div class="tersedia">Aktif</div>`
                : `<div class="tak-tersedia">Nonaktif</div>`;

            const row = `
                <tr class="baris-menu" data-id="${escapeHtml(akun.id)}">
                    <td>${escapeHtml(akun.email)}</td>
                    <td><span class="badge-role role-${roleClass}">${roleLabel}</span></td>
                    <td>
                        <div class="ketersediaan">${statusHTML}</div>
                    </td>
                </tr>
            `;

            akunTableBody.insertAdjacentHTML("beforeend", row);
        });
    }

    try {
        const [user, users] = await Promise.all([
            getCurrentUser(),
            getUsers()
        ]);

        localStorage.setItem("tsn_current_user", JSON.stringify(user));
        syncSidebarProfile(user);
        renderAkunTable(users);
    } catch (error) {
        console.error("Gagal memuat daftar akun:", error);
        if (error.status === 401 || error.status === 403) {
            localStorage.removeItem("access_token");
            localStorage.removeItem("tsn_current_user");
            window.location.href = "/frontend/index.html";
            return;
        }
        akunTableBody.innerHTML = `
            <tr>
                <td colspan="3" class="empty-state">
                    ${escapeHtml(error.message || "Gagal memuat data akun dari server.")}
                </td>
            </tr>
        `;
    }
});
