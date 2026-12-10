import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../api";

function formatDate(value) {
    return value ? new Date(value).toLocaleString() : "—";
}

function MyReservations() {
    const [reservations, setReservations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [canceling, setCanceling] = useState(null);
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let active = true;
        apiRequest("/borrower/me/reservations")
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
    }, [retry]);

    const retryLoad = () => {
        setError("");
        setLoading(true);
        setRetry((current) => current + 1);
    };

    const cancelReservation = async () => {
        if (!canceling) return;
        setBusyId(canceling.reservation_id);
        setError("");
        try {
            const result = await apiRequest(
                `/borrower/me/reservations/${canceling.reservation_id}`,
                { method: "DELETE" }
            );
            setMessage(result.message);
            setCanceling(null);
            const updated = await apiRequest("/borrower/me/reservations");
            setReservations(updated);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusyId(null);
        }
    };

    return (
        <main className="borrower-page">
            <header className="borrower-page-heading">
                <div>
                    <span className="eyebrow">YOUR ACCOUNT</span>
                    <h1>My reservations</h1>
                    <p>Follow your place in the queue and collection windows for reserved books.</p>
                </div>
                <div className="catalogue-count">{reservations.length}<span>reservation records</span></div>
            </header>

            {message && <div className="app-alert success" role="status">{message}<button onClick={() => setMessage("")} aria-label="Dismiss message">×</button></div>}
            {error && reservations.length > 0 && <div className="app-alert error" role="alert">{error}</div>}

            {loading ? (
                <div className="catalogue-loading">Loading your reservations…</div>
            ) : error && reservations.length === 0 ? (
                <section className="empty-state">
                    <h2>Reservations couldn't be loaded</h2>
                    <p>{error}</p>
                    <button className="button-primary" onClick={retryLoad}>Try again</button>
                </section>
            ) : reservations.length === 0 ? (
                <section className="empty-state">
                    <span className="empty-state-icon">◷</span>
                    <h2>No reservations yet</h2>
                    <p>If a title is unavailable, you can reserve it from Browse Books.</p>
                    <Link className="button-primary link-button" to="/books">Browse books</Link>
                </section>
            ) : (
                <div className="borrower-reservation-list">
                    {reservations.map((reservation) => (
                        <article className="borrower-reservation-card" key={reservation.reservation_id}>
                            <div className="reservation-card-top">
                                <span className={`reservation-status ${reservation.reservation_status.toLowerCase()}`}>
                                    {reservation.reservation_status}
                                </span>
                                {reservation.queue_position && <span className="queue-position">Queue #{reservation.queue_position}</span>}
                            </div>
                            <h2>{reservation.title}</h2>
                            <dl className="reservation-details">
                                <div><dt>Reserved</dt><dd>{formatDate(reservation.reserved_at)}</dd></div>
                                <div><dt>Collection window ends</dt><dd>{formatDate(reservation.expires_at)}</dd></div>
                                <div><dt>Notification</dt><dd>{reservation.notified_at ? `Recorded ${formatDate(reservation.notified_at)}` : "Waiting for a copy"}</dd></div>
                            </dl>
                            {reservation.reservation_status === "ACTIVE" && (
                                <button
                                    className="button-outline danger-outline"
                                    onClick={() => setCanceling(reservation)}
                                    disabled={busyId === reservation.reservation_id}
                                >Cancel reservation</button>
                            )}
                        </article>
                    ))}
                </div>
            )}

            <p className="borrower-footnote">
                A recorded notification means the reservation database has marked a copy ready. It does not confirm that an email was sent.
            </p>

            {canceling && (
                <div className="app-modal-backdrop" onClick={() => !busyId && setCanceling(null)}>
                    <section className="confirmation-modal" role="dialog" aria-modal="true" aria-labelledby="cancel-title" onClick={(event) => event.stopPropagation()}>
                        <button className="modal-close" onClick={() => setCanceling(null)} aria-label="Close dialog">×</button>
                        <span className="eyebrow">RESERVATION #{canceling.reservation_id}</span>
                        <h2 id="cancel-title">Cancel this reservation?</h2>
                        <p>{canceling.title} will be removed from your active queue. If you have been notified, the next person may be notified instead.</p>
                        <div className="modal-actions">
                            <button className="button-quiet" onClick={() => setCanceling(null)} disabled={Boolean(busyId)}>Keep reservation</button>
                            <button className="button-primary" onClick={cancelReservation} disabled={Boolean(busyId)}>
                                {busyId ? "Cancelling…" : "Confirm cancellation"}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}

export default MyReservations;
