import { useEffect, useMemo, useState } from "react";
import { apiRequest } from "../../api";

function getLoanStatus(loan) {
    if (loan.returned_at) return "Returned";
    if (new Date(`${loan.due_date}T00:00:00`) < new Date(new Date().toDateString())) return "Overdue";
    return "Active";
}

function MyLoans() {
    const [loans, setLoans] = useState([]);
    const [activeTab, setActiveTab] = useState("All");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let active = true;
        apiRequest("/borrower/me/loans")
            .then((data) => {
                if (active) setLoans(data);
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

    const loanRows = useMemo(() => loans.map((loan) => ({
        ...loan,
        status: getLoanStatus(loan)
    })), [loans]);
    const tabs = ["All", "Active", "Overdue", "Returned"];
    const visibleLoans = activeTab === "All"
        ? loanRows
        : loanRows.filter((loan) => loan.status === activeTab);

    return (
        <main className="borrower-page">
            <header className="borrower-page-heading">
                <div>
                    <span className="eyebrow">YOUR ACCOUNT</span>
                    <h1>My loans</h1>
                    <p>Keep an eye on due dates, returns, and late fees.</p>
                </div>
                <div className="catalogue-count">{loans.length}<span>loan records</span></div>
            </header>

            {error && loans.length > 0 && <div className="app-alert error" role="alert">{error}</div>}
            <nav className="borrower-tabs" aria-label="Filter loans">
                {tabs.map((tab) => (
                    <button
                        key={tab}
                        className={activeTab === tab ? "active" : ""}
                        onClick={() => setActiveTab(tab)}
                    >
                        {tab} <span>{tab === "All" ? loanRows.length : loanRows.filter((loan) => loan.status === tab).length}</span>
                    </button>
                ))}
            </nav>

            {loading ? (
                <div className="catalogue-loading">Loading your loan history…</div>
            ) : error && loans.length === 0 ? (
                <section className="empty-state">
                    <h2>Loan history couldn't be loaded</h2>
                    <p>{error}</p>
                    <button className="button-primary" onClick={retryLoad}>Try again</button>
                </section>
            ) : visibleLoans.length === 0 ? (
                <section className="empty-state">
                    <span className="empty-state-icon">▤</span>
                    <h2>{activeTab === "All" ? "No loans yet" : `No ${activeTab.toLowerCase()} loans`}</h2>
                    <p>Your borrowing history will appear here when a librarian issues a book to you.</p>
                </section>
            ) : (
                <div className="borrower-table-wrap">
                    <table className="borrower-table">
                        <thead>
                            <tr>
                                <th>Book</th>
                                <th>Issued</th>
                                <th>Due</th>
                                <th>Returned</th>
                                <th>Loan status</th>
                                <th>Late fee</th>
                                <th>Damage status</th>
                            </tr>
                        </thead>
                        <tbody>
                            {visibleLoans.map((loan) => (
                                <tr key={loan.loan_id}>
                                    <td><strong>{loan.title}</strong><small>Loan #{loan.loan_id} · {loan.issue_type}</small></td>
                                    <td>{new Date(loan.issued_at).toLocaleDateString()}</td>
                                    <td>{new Date(`${loan.due_date}T00:00:00`).toLocaleDateString()}</td>
                                    <td>{loan.returned_at ? new Date(loan.returned_at).toLocaleDateString() : "Not returned"}</td>
                                    <td><span className={`availability-pill ${loan.status.toLowerCase()}`}>{loan.status}</span></td>
                                    <td>Rs. {Number(loan.late_fee || 0).toLocaleString("en-IN")}</td>
                                    <td>{loan.damage_status}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </main>
    );
}

export default MyLoans;
