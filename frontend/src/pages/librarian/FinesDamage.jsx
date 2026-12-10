import { useCallback, useEffect, useState } from "react";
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
    return value ? new Date(value).toLocaleDateString() : "-";
}

function formatMoney(value) {
    return `Rs. ${Number(value || 0).toLocaleString("en-IN")}`;
}

function FinesDamage() {
    const navigate = useNavigate();
    const [activeTab, setActiveTab] = useState("Pending damage");
    const [cases, setCases] = useState({
        pending: [],
        disputed: [],
        confirmed: [],
        fines: []
    });
    const [loading, setLoading] = useState(true);
    const [processing, setProcessing] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [confirmation, setConfirmation] = useState(null);

    const fetchData = useCallback(async () => {
        const [pending, disputed, confirmed, fines] = await Promise.all([
            request("/pending-damage"),
            request("/disputed-damage"),
            request("/confirmed-damage"),
            request("/fines")
        ]);
        return { pending, disputed, confirmed, fines };
    }, []);

    const loadData = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            setCases(await fetchData());
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, [fetchData]);

    useEffect(() => {
        let active = true;
        fetchData()
            .then((data) => {
                if (active) setCases(data);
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
    }, [fetchData]);

    const confirmAction = (loan, title, description, endpoint, body, confirmLabel) => {
        setConfirmation({
            loanId: loan.loan_id,
            title,
            description,
            endpoint,
            body: { loan_id: loan.loan_id, ...body },
            confirmLabel
        });
    };

    const performAction = async () => {
        if (!confirmation) return;
        setProcessing(true);
        setError("");
        try {
            const result = await request(confirmation.endpoint, {
                method: "POST",
                body: JSON.stringify(confirmation.body)
            });
            setMessage(result.message);
            setConfirmation(null);
            await loadData();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setProcessing(false);
        }
    };

    const tabs = ["Pending damage", "Disputed cases", "Confirmed damage", "Late fees"];
    const tabData = {
        "Pending damage": cases.pending,
        "Disputed cases": cases.disputed,
        "Confirmed damage": cases.confirmed,
        "Late fees": cases.fines
    };

    return (
        <main className="management-page">
            <header className="management-header">
                <div>
                    <h1>Fines and Damage Management</h1>
                    <p>Review damage reports and inspect late fees calculated by the database.</p>
                </div>
                <div className="management-header-actions">
                    <button className="management-secondary-button" onClick={() => navigate("/dashboard")}>
                        Dashboard
                    </button>
                    <button className="management-primary-button" onClick={loadData} disabled={loading}>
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

            <nav className="management-tabs" aria-label="Fine and damage categories">
                {tabs.map((tab) => (
                    <button
                        key={tab}
                        className={activeTab === tab ? "active" : ""}
                        onClick={() => setActiveTab(tab)}
                    >
                        {tab} <span>{tabData[tab].length}</span>
                    </button>
                ))}
            </nav>

            {loading ? (
                <p className="management-loading">Loading fine and damage records...</p>
            ) : (
                <div className="management-table-wrap">
                    <table className="management-table">
                        {activeTab === "Late fees" ? (
                            <>
                                <thead>
                                    <tr>
                                        <th>Loan</th>
                                        <th>Borrower</th>
                                        <th>Book</th>
                                        <th>Due date</th>
                                        <th>Returned</th>
                                        <th>Days late</th>
                                        <th>Calculated fee</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {cases.fines.length ? cases.fines.map((item) => (
                                        <tr key={item.loan_id}>
                                            <td>#{item.loan_id}</td>
                                            <td>{item.borrower_name}<small>{item.university_id} · {item.borrower_type}</small></td>
                                            <td>{item.book_title}</td>
                                            <td>{formatDate(item.due_date)}</td>
                                            <td>{formatDate(item.returned_at)}</td>
                                            <td>{item.days_late}</td>
                                            <td>{formatMoney(item.late_fee)}</td>
                                        </tr>
                                    )) : (
                                        <tr><td className="management-empty" colSpan="7">No late fees are currently due.</td></tr>
                                    )}
                                </tbody>
                            </>
                        ) : (
                            <>
                                <thead>
                                    <tr>
                                        <th>Loan</th>
                                        <th>Borrower</th>
                                        <th>Book</th>
                                        <th>Returned</th>
                                        <th>Damage status</th>
                                        <th>Damage charge</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {tabData[activeTab].length ? tabData[activeTab].map((item) => (
                                        <tr key={item.loan_id}>
                                            <td>#{item.loan_id}</td>
                                            <td>{item.borrower_name}<small>{item.university_id} · {item.borrower_type}</small></td>
                                            <td>{item.book_title}</td>
                                            <td>{formatDate(item.returned_at)}</td>
                                            <td><span className={`management-status ${item.damage_status.toLowerCase()}`}>{item.damage_status}</span></td>
                                            <td>{formatMoney(item.damage_charge)}</td>
                                            <td>
                                                <div className="management-row-actions">
                                                    {activeTab === "Pending damage" && (
                                                        <>
                                                            <button onClick={() => confirmAction(
                                                                item,
                                                                "Confirm damage",
                                                                `Confirm the damage report for Loan #${item.loan_id}?`,
                                                                "/confirm-damage",
                                                                {},
                                                                "Confirm damage"
                                                            )}>Confirm</button>
                                                            <button className="management-warning-button" onClick={() => confirmAction(
                                                                item,
                                                                "Record dispute",
                                                                `Move Loan #${item.loan_id} to the disputed cases for review?`,
                                                                "/dispute-damage",
                                                                {},
                                                                "Record dispute"
                                                            )}>Dispute</button>
                                                        </>
                                                    )}
                                                    {activeTab === "Disputed cases" && (
                                                        <>
                                                            <button onClick={() => confirmAction(
                                                                item,
                                                                "Uphold damage claim",
                                                                `Uphold the damage claim for Loan #${item.loan_id}? The damage charge will stand.`,
                                                                "/resolve-dispute",
                                                                { uphold: true },
                                                                "Uphold claim"
                                                            )}>Uphold claim</button>
                                                            <button className="management-warning-button" onClick={() => confirmAction(
                                                                item,
                                                                "Reject damage claim",
                                                                `Reject the damage claim for Loan #${item.loan_id}? The database will restore the copy to available inventory.`,
                                                                "/resolve-dispute",
                                                                { uphold: false },
                                                                "Reject claim"
                                                            )}>Reject claim</button>
                                                        </>
                                                    )}
                                                    {activeTab === "Confirmed damage" && item.damage_status === "CONFIRMED" && (
                                                        <button onClick={() => confirmAction(
                                                            item,
                                                            "Post damage charge",
                                                            `Post the ${formatMoney(item.damage_charge)} charge for Loan #${item.loan_id}?`,
                                                            "/post-damage-charge",
                                                            {},
                                                            "Post charge"
                                                        )}>Post charge</button>
                                                    )}
                                                    {activeTab === "Confirmed damage" && item.damage_status === "POSTED" && (
                                                        <span>Charge posted {formatDate(item.damage_posted_at)}</span>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    )) : (
                                        <tr><td className="management-empty" colSpan="7">No records in this category.</td></tr>
                                    )}
                                </tbody>
                            </>
                        )}
                    </table>
                </div>
            )}

            <p className="management-footnote">
                Late fees and damage charges are calculated from the database rules. Posting a damage charge updates its status; this project does not include a separate payment ledger.
            </p>

            {confirmation && (
                <div className="management-modal-overlay" onClick={() => !processing && setConfirmation(null)}>
                    <section className="management-modal" role="dialog" aria-modal="true" aria-labelledby="damage-confirm-title" onClick={(event) => event.stopPropagation()}>
                        <h2 id="damage-confirm-title">{confirmation.title}</h2>
                        <p>{confirmation.description}</p>
                        <div className="management-modal-actions">
                            <button className="management-secondary-button" onClick={() => setConfirmation(null)} disabled={processing}>Cancel</button>
                            <button className="management-primary-button" onClick={performAction} disabled={processing}>
                                {processing ? "Processing..." : confirmation.confirmLabel}
                            </button>
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}

export default FinesDamage;
