import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "../api";

function formatDate(value) {
    return value ? new Date(value).toLocaleString() : "—";
}

function ProfileChangeRequests() {
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const loadRequests = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            setRequests(await apiRequest("/profile/requests"));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        apiRequest("/profile/requests")
            .then((data) => {
                if (active) setRequests(data);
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

    const reviewRequest = async (item, status) => {
        const note = window.prompt(
            status === "APPROVED" ? "Optional note for this approved request:" : "Reason for rejecting this request:",
            ""
        );
        if (note === null) return;
        if (status === "REJECTED" && !note.trim()) {
            setError("Add a short reason when rejecting a request.");
            return;
        }

        setBusyId(item.request_id);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest(`/profile/requests/${item.request_id}`, {
                method: "PUT",
                body: JSON.stringify({ status, reviewer_note: note })
            });
            setMessage(result.message);
            await loadRequests();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusyId(null);
        }
    };

    return (
        <main className="management-page">
            <header className="management-header">
                <div>
                    <span className="eyebrow">MEMBER SERVICES</span>
                    <h1>Profile change requests</h1>
                    <p>Review member requests for account-name, email, and department changes.</p>
                </div>
                <button className="management-primary-button" onClick={loadRequests} disabled={loading}>
                    {loading ? "Refreshing…" : "Refresh"}
                </button>
            </header>
            {message && <div className="management-notice management-success" role="status">{message}</div>}
            {error && <div className="management-notice management-error" role="alert">{error}</div>}
            {loading ? (
                <p className="management-loading">Loading requests…</p>
            ) : (
                <div className="request-card-grid">
                    {requests.length ? requests.map((item) => (
                        <article className="profile-request-card" key={item.request_id}>
                            <header>
                                <div>
                                    <span className="eyebrow">REQUEST #{item.request_id} · {item.requester_role}</span>
                                    <h2>{item.requester_name || "Account unavailable"}</h2>
                                    <p>{item.requester_email} · ID {item.requester_identifier || "—"}</p>
                                </div>
                                <span className={`management-status ${item.request_status.toLowerCase()}`}>{item.request_status}</span>
                            </header>
                            <dl>
                                {Object.entries(item.requested_changes || {}).map(([field, value]) => (
                                    <div key={field}><dt>{field.replaceAll("_", " ")}</dt><dd>{value}</dd></div>
                                ))}
                            </dl>
                            <p className="profile-request-reason">{item.reason}</p>
                            {item.reviewer_note && <p className="profile-request-note">Review note: {item.reviewer_note}</p>}
                            <small>Submitted {formatDate(item.created_at)}</small>
                            {item.request_status === "PENDING" && (
                                <div className="management-row-actions">
                                    <button onClick={() => reviewRequest(item, "APPROVED")} disabled={busyId === item.request_id}>Approve changes</button>
                                    <button className="management-warning-button" onClick={() => reviewRequest(item, "REJECTED")} disabled={busyId === item.request_id}>Reject</button>
                                </div>
                            )}
                        </article>
                    )) : (
                        <div className="empty-state"><h2>No profile requests</h2><p>New member requests will appear here.</p></div>
                    )}
                </div>
            )}
        </main>
    );
}

export default ProfileChangeRequests;
