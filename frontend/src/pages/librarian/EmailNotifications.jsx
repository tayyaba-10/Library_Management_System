import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../../api";

const typeLabels = {
    OVERDUE_REMINDER: "Overdue loan",
    DAMAGE_NOTICE: "Damage update",
    RESERVATION_AVAILABLE: "Reserved book ready"
};

function formatDate(value) {
    return value ? new Date(value).toLocaleString() : "—";
}

function EmailNotifications() {
    const [candidates, setCandidates] = useState([]);
    const [filter, setFilter] = useState("ALL");
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState("");
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const loadCandidates = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            setCandidates(await apiRequest("/librarian/email-candidates"));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        apiRequest("/librarian/email-candidates")
            .then((data) => {
                if (active) setCandidates(data);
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
    }, []);

    const visibleCandidates = useMemo(() => filter === "ALL"
        ? candidates
        : candidates.filter((item) => item.notification_type === filter), [candidates, filter]);

    const sendEmail = async (candidate) => {
        const key = `${candidate.notification_type}:${candidate.reference_id}`;
        setBusyId(key);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest("/librarian/send-email", {
                method: "POST",
                body: JSON.stringify({
                    notification_type: candidate.notification_type,
                    reference_id: candidate.reference_id
                })
            });
            setMessage(result.message);
            await loadCandidates();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusyId("");
        }
    };

    return (
        <main className="management-page">
            <header className="management-header">
                <div>
                    <span className="eyebrow">BORROWER COMMUNICATION</span>
                    <h1>Email notifications</h1>
                    <p>Review overdue loans, recorded damage, and reservations ready for collection.</p>
                </div>
                <button className="management-primary-button" onClick={loadCandidates} disabled={loading}>
                    {loading ? "Refreshing…" : "Refresh"}
                </button>
            </header>
            <div className="management-notice">
                Email delivery requires the library SMTP settings in <code>backend/.env</code>. A reminder can be sent once per record every 24 hours.
            </div>
            {message && <div className="management-notice management-success" role="status">{message}</div>}
            {error && <div className="management-notice management-error" role="alert">{error}</div>}

            <nav className="management-tabs" aria-label="Filter email notifications">
                {[
                    ["ALL", "All"],
                    ["OVERDUE_REMINDER", "Overdue"],
                    ["DAMAGE_NOTICE", "Damage"],
                    ["RESERVATION_AVAILABLE", "Ready for pickup"]
                ].map(([value, label]) => (
                    <button className={filter === value ? "active" : ""} key={value} onClick={() => setFilter(value)}>
                        {label}<span>{value === "ALL" ? candidates.length : candidates.filter((item) => item.notification_type === value).length}</span>
                    </button>
                ))}
            </nav>

            {loading ? (
                <p className="management-loading">Loading notification candidates…</p>
            ) : (
                <div className="management-table-wrap">
                    <table className="management-table">
                        <thead>
                            <tr><th>Type</th><th>Borrower</th><th>Book</th><th>Details</th><th>Last email</th><th>Action</th></tr>
                        </thead>
                        <tbody>
                            {visibleCandidates.length ? visibleCandidates.map((item) => {
                                const key = `${item.notification_type}:${item.reference_id}`;
                                const sentRecently = item.sent_recently;
                                return (
                                    <tr key={key}>
                                        <td><span className="management-status active">{typeLabels[item.notification_type]}</span></td>
                                        <td>{item.borrower_name}<small>{item.borrower_email} · {item.university_id}</small></td>
                                        <td>{item.book_title}<small>Record #{item.reference_id}</small></td>
                                        <td>{item.notification_type === "OVERDUE_REMINDER"
                                            ? `Due ${formatDate(item.due_date)}`
                                            : item.notification_type === "DAMAGE_NOTICE"
                                                ? `Status: ${item.damage_status}`
                                                : `Collect by ${formatDate(item.collect_before)}`}</td>
                                        <td>{formatDate(item.last_sent_at)}</td>
                                        <td>
                                            <button
                                                className="management-primary-button"
                                                onClick={() => sendEmail(item)}
                                                disabled={busyId === key || sentRecently || !item.borrower_email}
                                            >
                                                {busyId === key ? "Sending…" : sentRecently ? "Sent today" : "Send email"}
                                            </button>
                                        </td>
                                    </tr>
                                );
                            }) : (
                                <tr><td className="management-empty" colSpan="6">No notifications match this filter.</td></tr>
                            )}
                        </tbody>
                    </table>
                </div>
            )}
        </main>
    );
}

export default EmailNotifications;
