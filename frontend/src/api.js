const API_BASE_URL = "http://localhost:5000/api";

export function apiUrl(path) {
    return `${API_BASE_URL}${path}`;
}

export async function apiRequest(path, options = {}) {
    const response = await fetch(apiUrl(path), {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            Authorization: `Bearer ${localStorage.getItem("token")}`,
            ...options.headers
        }
    });

    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error("The server returned an unreadable response.");
    }

    if (!response.ok) {
        throw new Error(data.message || "The request failed.");
    }
    return data;
}

export function getOpenLibraryCover(isbn, size = "M") {
    if (!isbn) return "";
    const normalizedIsbn = String(isbn).replace(/[-\s]/g, "").toUpperCase();
    return `https://covers.openlibrary.org/b/isbn/${encodeURIComponent(normalizedIsbn)}-${size}.jpg?default=false`;
}

export function normalizeIsbn13(value) {
    const isbn = String(value || "").replace(/[-\s]/g, "").toUpperCase();
    if (/^\d{13}$/.test(isbn)) return isbn;
    if (!/^\d{9}[\dX]$/.test(isbn)) return null;

    const firstTwelve = `978${isbn.slice(0, 9)}`;
    const checksum = [...firstTwelve].reduce(
        (sum, digit, index) => sum + Number(digit) * (index % 2 === 0 ? 1 : 3),
        0
    );
    return `${firstTwelve}${(10 - (checksum % 10)) % 10}`;
}
