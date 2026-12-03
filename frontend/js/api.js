const _IS_LOCALHOST = ["127.0.0.1", "localhost"].includes(window.location.hostname);

const API_BASE_URL = (
    window.TSN_API_BASE_URL ||
    (_IS_LOCALHOST ? "http://127.0.0.1:8000/api" : "/api")
).replace(/\/+$/, "");

function getAuthHeaders() {
    const token = localStorage.getItem("access_token");

    if (!token) {
        throw new Error("Sesi login tidak ditemukan.");
    }

    return {
        Authorization: `Bearer ${token}`
    };
}

async function apiRequest(path, options = {}) {
    const {
        auth = false,
        customerToken = null,
        headers: extraHeaders = {},
        ...fetchOptions
    } = options;

    const headers = new Headers(extraHeaders);

    if (
        typeof fetchOptions.body === "string" &&
        !headers.has("Content-Type")
    ) {
        headers.set("Content-Type", "application/json");
    }

    if (auth) {
        const token = localStorage.getItem("access_token");

        if (!token) {
            throw new Error("Sesi login tidak ditemukan.");
        }

        headers.set("Authorization", `Bearer ${token}`);
    }

    if (customerToken) {
        headers.set("X-Customer-Token", customerToken);
    }

    let response;

    try {
        response = await fetch(`${API_BASE_URL}${path}`, {
            ...fetchOptions,
            headers
        });
    } catch {
        throw new Error(
            "Backend tidak bisa dijangkau. Periksa alamat API dan koneksi."
        );
    }

    const result = await response.json().catch(() => ({}));

    if (!response.ok || result.success === false) {
        const error = new Error(
            result.message || `Request gagal (${response.status}).`
        );
        error.status = response.status;
        throw error;
    }

    return result;
}

function apiImageUrl(path) {
    if (!path) return "";
    if (/^https?:\/\//i.test(path)) return path;

    const apiOrigin = API_BASE_URL.startsWith("http")
        ? API_BASE_URL.replace(/\/api\/?$/, "/")
        : `${window.location.origin}/`;
    return new URL(path, apiOrigin).href;
}

async function getMenus(filters = {}) {
    const params = new URLSearchParams(filters);
    const query = params.toString();

    const result = await apiRequest(
        `/menus${query ? `?${query}` : ""}`
    );

    return result.data;
}

async function createMenu(payload) {
    const result = await apiRequest("/menus", {
        method: "POST",
        auth: true,
        body: JSON.stringify(payload)
    });

    return result.data;
}

async function updateMenu(menuId, payload) {
    const result = await apiRequest(`/menus/${menuId}`, {
        method: "PUT",
        auth: true,
        body: JSON.stringify(payload)
    });

    return result.data;
}

async function deleteMenu(menuId) {
    return apiRequest(`/menus/${menuId}`, {
        method: "DELETE",
        auth: true
    });
}

async function uploadMenuImage(menuId, file) {
    const formData = new FormData();
    formData.append("image", file);

    const result = await apiRequest(`/menus/${menuId}/image`, {
        method: "POST",
        auth: true,
        body: formData
    });

    return result.data;
}

async function getCategories() {
    const result = await apiRequest("/categories");
    return result.data;
}

// auth.js memakai result.data, jadi fungsi login mengembalikan respons penuh.
async function loginUser(email, password) {
    return apiRequest("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password })
    });
}

async function getCurrentUser() {
    const result = await apiRequest("/auth/me", {
        auth: true
    });

    return result.data;
}

async function getReportSummary() {
    const result = await apiRequest("/reports/summary", {
        auth: true
    });

    return result.data;
}

async function getReportTransactions(limit = 100) {
    const params = new URLSearchParams({
        limit: String(limit)
    });

    const result = await apiRequest(
        `/reports/transactions?${params}`,
        { auth: true }
    );

    return result.data;
}

async function getReportSummaryByRange(dateFrom, dateTo) {
    const params = new URLSearchParams({
        date_from: dateFrom,
        date_to: dateTo
    });

    const result = await apiRequest(
        `/reports/summary?${params}`,
        { auth: true }
    );

    return result.data;
}

async function getReportTransactionsByRange(
    dateFrom,
    dateTo,
    limit = 100,
    offset = 0
) {
    const params = new URLSearchParams({
        date_from: dateFrom,
        date_to: dateTo,
        limit: String(limit),
        offset: String(offset)
    });

    const result = await apiRequest(
        `/reports/transactions?${params}`,
        { auth: true }
    );

    return result.data;
}

async function createCustomerAccess(qrToken) {
    const result = await apiRequest("/customer/access", {
        method: "POST",
        body: JSON.stringify({ qr_token: qrToken })
    });

    return result.data;
}

async function getCustomerTable(customerToken) {
    const result = await apiRequest("/customer/table", {
        customerToken
    });

    return result.data;
}

async function createCustomerOrder(customerToken, payload) {
    const result = await apiRequest("/customer/orders", {
        method: "POST",
        customerToken,
        body: JSON.stringify(payload)
    });

    return result.data;
}

async function getNewOrders(since = null) {
    const query = since
        ? `?since=${encodeURIComponent(since)}`
        : "";

    const result = await apiRequest(
        `/cashier/orders/new${query}`,
        { auth: true }
    );

    return result.data;
}

async function getUsers() {
    const result = await apiRequest("/users", {
        auth: true
    });

    return result.data;
}

async function createCashier(payload) {
    const result = await apiRequest("/users", {
        method: "POST",
        auth: true,
        body: JSON.stringify(payload)
    });

    return result.data;
}

async function updateUser(userId, payload) {
    const result = await apiRequest(`/users/${userId}`, {
        method: "PATCH",
        auth: true,
        body: JSON.stringify(payload)
    });

    return result.data;
}

async function resetCashierPassword(userId, newPassword) {
    const result = await apiRequest(`/users/${userId}/password`, {
        method: "PUT",
        auth: true,
        body: JSON.stringify({ new_password: newPassword })
    });

    return result.data;
}

async function getCashierSummary() {
    const result = await apiRequest("/cashier/summary", { auth: true });
    return result.data;
}

async function getCashierTables() {
    const result = await apiRequest("/cashier/tables", { auth: true });
    return result.data;
}

async function getCashierTransactions(filters = {}) {
    const params = new URLSearchParams();
    if (filters.dateFrom) params.set("date_from", filters.dateFrom);
    if (filters.dateTo) params.set("date_to", filters.dateTo);
    if (filters.search) params.set("search", filters.search);
    if (filters.paymentMethod) params.set("payment_method", filters.paymentMethod);
    if (filters.limit != null) params.set("limit", String(filters.limit));
    if (filters.offset != null) params.set("offset", String(filters.offset));

    const query = params.toString();
    const result = await apiRequest(
        `/cashier/transactions${query ? `?${query}` : ""}`,
        { auth: true }
    );

    return result.data;
}

async function getOpenCashierSessions() {
    const result = await apiRequest("/cashier/sessions", { auth: true });
    return result.data;
}

async function getCashierSessionDetails(sessionId) {
    const result = await apiRequest(
        `/cashier/sessions/${sessionId}`,
        { auth: true }
    );

    return result.data;
}

async function getCashierReceipt(sessionId) {
    const result = await apiRequest(
        `/cashier/sessions/${sessionId}/receipt`,
        { auth: true }
    );

    return result.data;
}

const CashierReceipt = getCashierReceipt;

async function adjustCashierSession(sessionId, payload) {
    const result = await apiRequest(
        `/cashier/sessions/${sessionId}/adjustments`,
        {
            method: "POST",
            auth: true,
            body: JSON.stringify(payload)
        }
    );
    return result.data;
}

async function postCashierPayment(sessionId, payload) {
    const result = await apiRequest(
        `/cashier/sessions/${sessionId}/payment`,
        {
            method: "POST",
            auth: true,
            body: JSON.stringify(payload)
        }
    );
    return result.data;
}

async function cancelCashierSession(sessionId, reason) {
    const result = await apiRequest(
        `/cashier/sessions/${sessionId}/cancel`,
        {
            method: "POST",
            auth: true,
            body: JSON.stringify({ reason })
        }
    );
    return result.data;
}

async function getSpiceLevels() {
    const result = await apiRequest("/spice-levels");
    return result.data;
}

window.TSNApi = {
    getMenus,
    apiImageUrl,
    createCustomerAccess,
    getCustomerTable,
    createCustomerOrder,

    getCartStorageKey() {
    const tableNumber = sessionStorage.getItem("tsn_table_number");

        return tableNumber
            ? `tsn_cart:table:${encodeURIComponent(tableNumber)}`
            : "tsn_cart:guest";
    }
};

window.getMenus = getMenus;
window.getCurrentUser = getCurrentUser;
window.apiRequest = apiRequest;

window.TSNCartStore = (() => {
    const getKey = () => {
        const tableNumber = sessionStorage.getItem("tsn_table_number");

        return tableNumber
            ? `tsn_cart:table:${encodeURIComponent(tableNumber)}`
            : "tsn_cart:guest";
    };

    return {
        load() {
            try {
                return JSON.parse(sessionStorage.getItem(getKey()) || "{}");
            } catch {
                return {};
            }
        },

        save(cart) {
            sessionStorage.setItem(getKey(), JSON.stringify(cart));
        }
    };
})();