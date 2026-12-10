import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

const API_URL = "http://localhost:5000/api/librarian";

async function request(path, options = {}) {
    const response = await fetch(`${API_URL}${path}`, {
        ...options,
        headers: {
            ...(options.body ? { "Content-Type": "application/json" } : {}),
            Authorization: `Bearer ${localStorage.getItem("token")}`,
            ...options.headers
        }
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || "The request failed.");
    }
    return data;
}

function formatDate(value) {
    return value ? new Date(value).toLocaleString() : "-";
}

function ManageReservations() {
    const navigate = useNavigate();
    const [reservations, setReservations] = useState([]);
    const [activeTab, setActiveTab] = useState("All");
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [reservationToCancel, setReservationToCancel] = useState(null);

    const fetchReservations = useCallback(() => request("/reservations"), []);

    const loadReservations = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            setReservations(await fetchReservations());
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, [fetchReservations]);

    useEffect(() => {
        let active = true;
        fetchReservations()
            .then((data) => {
                if (active) setReservations(data);
            })
            .catch((requestError) => {
                if (active) setError(requestError.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [fetchReservations]);

    const tabs = ["All", "Active", "Expiry due", "Fulfilled", "Cancelled", "Expired"];
    const visibleReservations = useMemo(() => reservations.filter((reservation) => {
        const status = reservation.display_status.toLowerCase();
        const matchesTab = activeTab === "All"
            || (activeTab === "Expiry due" && status === "expiry due")
            || status === activeTab.toLowerCase();
        const searchText = search.toLowerCase();
        const matchesSearch = [
            reservation.reservation_id,
            reservation.book_title,
            reservation.borrower_name,
            reservation.university_id
        ].some((value) => String(value || "").toLowerCase().includes(searchText));
        return matchesTab && matchesSearch;
    }), [activeTab, reservations, search]);

    const cancelReservation = async () => {
        if (!reservationToCancel) return;
        setProcessing(true);
        setError("");
        try {
            const result = await request(
                `/reservations/${reservationToCancel.reservation_id}/cancel`,
                { method: "POST" }
            );
            setMessage(result.message);
            setReservationToCancel(null);
            await loadReservations();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setProcessing(false);
        }
    };

    const runMaintenance = async () => {
        setProcessing(true);
        setError("");
        try {
            const result = await request("/reservations/run-maintenance", { method: "POST" });
            setMessage(result.message);
            await loadReservations();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setProcessing(false);
        }
    };

    const countForTab = (tab) => reservations.filter((reservation) => {
        const status = reservation.display_status.toLowerCase();
        return tab === "All"
            || (tab === "Expiry due" && status === "expiry due")
            || status === tab.toLowerCase();
    }).length;

    return (
        <main className="management-page">
            <header className="management-header">
                <div>
                    <h1>Manage Reservations</h1>
                    <p>Review queue positions, collection windows, and reservation status.</p>
                </div>
                <div className="management-header-actions">
                    <button className="management-secondary-button" onClick={() => navigate("/dashboard")}>
                        Dashboard
                    </button>
                    <button
                        className="management-secondary-button"
                        onClick={runMaintenance}
                        disabled={processing}
                        title="Expire overdue reservation windows and notify the next queue member in the database."
                    >
                        Run expiry check
                    </button>
                    <button className="management-primary-button" onClick={loadReservations} disabled={loading}>
                        {loading ? "Refreshing..." : "Refresh"}
                    </button>
                </div>
            </header>

            {message && (
                <div className="management-notice management-success" role="status">
                    {message}
                    <button onClick={() => setMessage("")} aria-label="Dismiss message">×</button>
                </div>
            )}
            {error && (
                <div className="management-notice management-error" role="alert">
                    {error}
                    <button onClick={() => setError("")} aria-label="Dismiss error">×</button>
                </div>
            )}

            <section className="reservation-summary">
                <div><strong>{reservations.filter((item) => item.reservation_status === "ACTIVE").length}</strong><span>Active reservations</span></div>
                <div><strong>{reservations.filter((item) => item.display_status === "EXPIRY DUE").length}</strong><span>Expiry checks due</span></div>
                <div><strong>{reservations.filter((item) => item.notified_at).length}</strong><span>Ready notifications recorded</span></div>
            </section>

            <nav className="management-tabs" aria-label="Reservation status filters">
                {tabs.map((tab) => (
                    <button
                        key={tab}
                        className={activeTab === tab ? "active" : ""}
                        onClick={() => setActiveTab(tab)}
                    >
                        {tab} <span>{countForTab(tab)}</span>
                    </button>
                ))}
            </nav>

            <label className="management-search">
                <span>Search reservations</span>
                <input
                    type="search"
                    placeholder="Reservation ID, book, borrower or university ID"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                />
            </label>

            {loading ? (
                <p className="management-loading">Loading reservations...</p>
            ) : (
                <div className="management-table-wrap">
                    <table className="management-table reservations-table">
                        <thead>
                            <tr>
                                <th>Reservation</th>
                                <th>Borrower</th>
                                <th>Book</th>
                                <th>Queue position</th>
                                <th>Availability / queue</th>
                                <th>Reserved</th>
                                <th>Expires</th>
                                <th>Status</th>
                                <th>Notification</th>
                                <th>Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleReservations.length ? visibleReservations.map((reservation) => (
                                <tr key={reservation.reservation_id}>
                                    <td>#{reservation.reservation_id}</td>
                                    <td>{reservation.borrower_name}<small>{reservation.university_id} · {reservation.borrower_type}</small></td>
                                    <td>{reservation.book_title}</td>
                                    <td>{reservation.queue_position ?? "-"}</td>
                                    <td>{reservation.available_quantity} available · {reservation.active_reservations} waiting</td>
                                    <td>{formatDate(reservation.reserved_at)}</td>
                                    <td>{formatDate(reservation.expires_at)}</td>
                                    <td>
                                        <span className={`management-status ${reservation.display_status.toLowerCase().replaceAll(" ", "-")}`}>
                                            {reservation.display_status}
                                        </span>
                                    </td>
                                    <td>
                                        {reservation.notification_status}
                                        {reservation.notified_at && <small>{formatDate(reservation.notified_at)}</small>}
                                    </td>
                                    <td>
                                        {reservation.reservation_status === "ACTIVE" ? (
                                            <button
                                                className="management-warning-button"
                                                onClick={() => setReservationToCancel(reservation)}
                                                disabled={processing}
                                            >
                                                Cancel
                                            </button>
                                        ) : "-"}
                                    </td>
                                </tr>
                            )) : (
                                <tr><td className="management-empty" colSpan="10">No reservations match this filter.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}

            <p className="management-footnote">
                “Notification recorded” reflects the database reservation workflow only. This project has no verified email-delivery integration. Expired collection windows become EXPIRED when the expiry check runs.
            </p>

            {reservationToCancel && (
                <div className="management-modal-overlay" onClick={() => !processing && setReservationToCancel(null)}>
                    <section className="management-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-reservation-title" onClick={(event) => event.stopPropagation()}>
                        <h2 id="cancel-reservation-title">Cancel reservation</h2>
                        <p>Cancel Reservation #{reservationToCancel.reservation_id} for {reservationToCancel.book_title}? The database may pass a notified copy to the next person in the queue.</p>
                        <div className="management-modal-actions">
                            <button className="management-secondary-button" onClick={() => setReservationToCancel(null)} disabled={processing}>Keep reservation</button>
                            <button className="management-primary-button" onClick={cancelReservation} disabled={processing}>
                                {processing ? "Processing..." : "Confirm cancellation"}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}

export default ManageReservations;
