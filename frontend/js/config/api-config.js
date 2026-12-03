// Lokal (Live Server): ke uvicorn port 8000. Produksi (Vercel): same-origin /api.
const _isLocalHost = ["127.0.0.1", "localhost"].includes(window.location.hostname);
window.TSN_API_BASE_URL = _isLocalHost ? "http://127.0.0.1:8000/api" : "/api";
