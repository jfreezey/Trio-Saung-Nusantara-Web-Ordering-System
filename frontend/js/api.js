const API_BASE_URL = (
    window.TSN_API_BASE_URL || "http://127.0.0.1:8000/api"
).replace(/\/+$/, "");

async function apiRequest(path, {
    auth = false,
    customerToken = null,
    headers: extraHeaders = {},
    ...options
} = {}) {
    const headers = new Headers(extraHeaders);

    if (typeof options.body === "string" && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
    }

    if (auth) {
        const token = localStorage.getItem("access_token");
        if (!token) throw new Error("Sesi login tidak ditemukan.");
        headers.set("Authorization", `Bearer ${token}`);
    }

    if (customerToken) {
        headers.set("X-Customer-Token", customerToken);
    }

    let response;
    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...options,
            headers
        });
    } catch {
        throw new Error("Backend tidak bisa dijangkau. Periksa alamat API dan koneksi.");
    }

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
        const error = new Error(result.message || `Request gagal (${response.status}).`);
        error.status = response.status;
        throw error;
    }

    return result;
}

function apiImageUrl(path) {
    if (!path) return "";
    const apiOrigin = API_BASE_URL.replace(/\/api\/?$/, "/");
    return new URL(path, apiOrigin).href;
}

async function getMenus(filters = {}) {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null && value !== "") {
            params.set(key, String(value));
        }
    }

    const query = params.toString();
    return (await apiRequest(`/menus${query ? `?${query}` : ""}`)).data;
}

async function getCategories() {
    return (await apiRequest("/categories")).data;
}

// Tetap mengembalikan envelope penuh karena auth.js memakai result.data.
async function loginUser(email, password) {
    return apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
    });
}

async function getCurrentUser() {
    return (await apiRequest("/auth/me", { auth: true })).data;
}

async function createCustomerAccess(qrToken) {
    return (await apiRequest("/customer/access", {
        method: "POST",
        body: JSON.stringify({ qr_token: qrToken })
    })).data;
}

async function getCustomerTable(token) {
    return (await apiRequest("/customer/table", {
        customerToken: token
    })).data;
}

async function createCustomerOrder(token, payload) {
    return (await apiRequest("/customer/orders", {
        method: "POST",
        customerToken: token,
        body: JSON.stringify(payload)
    })).data;
}

async function getNewOrders(since) {
    const query = since ? `?since=${encodeURIComponent(since)}` : "";
    return (await apiRequest(`/cashier/orders/new${query}`, {
        auth: true
    })).data;
}

async function paySession(sessionId, payment) {
    return (await apiRequest(`/cashier/sessions/${sessionId}/payment`, {
        method: "POST",
        auth: true,
        body: JSON.stringify(payment)
    })).data;
}

async function getReportSummaryByRange(dateFrom, dateTo) {
    const params = new URLSearchParams({
        date_from: dateFrom,
        date_to: dateTo
    });

    return (await apiRequest(`/reports/summary?${params}`, {
        auth: true
    })).data;
}

async function getReportTransactionsByRange(
    dateFrom, dateTo, limit = 100, offset = 0
) {
    const params = new URLSearchParams({
        date_from: dateFrom,
        date_to: dateTo,
        limit: String(limit),
        offset: String(offset)
    });

    return (await apiRequest(`/reports/transactions?${params}`, {
        auth: true
    })).data;
}