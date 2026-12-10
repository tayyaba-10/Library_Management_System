
import { useEffect, useState } from "react";

function ManageLoans() {
    const [loans, setLoans] = useState([]);
    const [activeTab, setActiveTab] = useState("Active");
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [message, setMessage] = useState("");

    const [modal, setModal] = useState(null);
    const [damaged, setDamaged] = useState(false);
    const [processing, setProcessing] = useState(false);

    const fetchLoans = async () => {
        try {
            const token = localStorage.getItem("token");

            const response = await fetch(
                "http://localhost:5000/api/librarian/loans",
                {
                    headers: {
                        Authorization: `Bearer ${token}`
                    }
                }
            );

            const data = await response.json();

            console.log("Loans returned by API:", data);

            if (!response.ok) {
                throw new Error(data.message || "Failed to fetch loans");
            }

            setLoans(data);
        } catch (error) {
            setMessage(error.message);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchLoans();
    }, []);

    const openReturnModal = (loanId) => {
        setDamaged(false);
        setModal({
            type: "return",
            loanId
        });
    };

    const openReissueModal = (loanId) => {
        setModal({
            type: "reissue",
            loanId
        });
    };

    const closeModal = () => {
        if (!processing) {
            setModal(null);
        }
    };

    const handleReturn = async () => {
        if (!modal) return;

        setProcessing(true);

        try {
            const token = localStorage.getItem("token");

            const response = await fetch(
                "http://localhost:5000/api/librarian/return-book",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        loan_id: modal.loanId,
                        damaged
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Return failed");
            }

            setMessage(
                `Book returned successfully. Late fee: Rs. ${
                    data.late_fee ?? data.p_late_fee ?? 0
                }`
            );

            setModal(null);
            await fetchLoans();

        } catch (error) {
            setMessage(error.message);
        } finally {
            setProcessing(false);
        }
    };

    const handleReissue = async () => {
        if (!modal) return;

        setProcessing(true);

        try {
            const token = localStorage.getItem("token");

            const response = await fetch(
                "http://localhost:5000/api/librarian/reissue-book",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        loan_id: modal.loanId
                    })
                }
            );

            const data = await response.json();

            console.log("Reissue API response:", data);

            if (!response.ok) {
                throw new Error(data.message || "Reissue failed");
            }

            const newLoanId =
                data.new_loan_id ??
                data.p_new_loan_id ??
                data.loan_id;

            setMessage(
                `Book reissued successfully. New Loan ID: ${
                    newLoanId ?? "Check database"
                }`
            );

            setModal(null);
            await fetchLoans();

        } catch (error) {
            setMessage(error.message);
        } finally {
            setProcessing(false);
        }
    };

    const tabs = ["Active", "Overdue", "Returned"];

    const filteredLoans = loans.filter((loan) => {
        const matchesTab = loan.loan_status === activeTab;
        const searchText = search.toLowerCase();

        const matchesSearch =
            String(loan.loan_id).includes(searchText) ||
            loan.borrower_name?.toLowerCase().includes(searchText) ||
            loan.university_id?.toLowerCase().includes(searchText) ||
            loan.book_title?.toLowerCase().includes(searchText) ||
            loan.barcode?.toLowerCase().includes(searchText);

        return matchesTab && matchesSearch;
    });

    if (loading) {
        return (
            <div className="manage-loans-page">
                Loading loans...
            </div>
        );
    }

    return (
        <div className="manage-loans-page">

            <div className="manage-loans-header">
                <div>
                    <h1>Manage Loans</h1>
                    <p>View and manage all book borrowing records.</p>
                </div>

                <button
                    onClick={fetchLoans}
                    className="loan-refresh-btn"
                >
                    Refresh
                </button>
            </div>

            {message && (
                <div className="loan-message">
                    {message}
                    <button onClick={() => setMessage("")}>
                        ×
                    </button>
                </div>
            )}

            <div className="loan-summary">

                <div className="loan-summary-card">
                    <h3>
                        {loans.filter(l => l.loan_status === "Active").length}
                    </h3>
                    <p>Active Loans</p>
                </div>

                <div className="loan-summary-card">
                    <h3>
                        {loans.filter(l => l.loan_status === "Overdue").length}
                    </h3>
                    <p>Overdue Loans</p>
                </div>

                <div className="loan-summary-card">
                    <h3>
                        {loans.filter(l => l.loan_status === "Returned").length}
                    </h3>
                    <p>Returned Loans</p>
                </div>

            </div>

            <div className="loan-tabs">
                {tabs.map(tab => (
                    <button
                        key={tab}
                        className={activeTab === tab ? "active" : ""}
                        onClick={() => setActiveTab(tab)}
                    >
                        {tab}
                    </button>
                ))}
            </div>

            <div className="loan-search">
                <input
                    type="text"
                    placeholder="Search by loan ID, borrower, university ID or book..."
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                />
            </div>

            <div className="loan-table-container">

                <table className="loan-table">

                    <thead>
                        <tr>
                            <th>Loan ID</th>
                            <th>Borrower</th>
                            <th>University ID</th>
                            <th>Type</th>
                            <th>Book</th>
                            <th>Issued</th>
                            <th>Due Date</th>
                            <th>Returned</th>
                            <th>Status</th>
                            <th>Actions</th>
                        </tr>
                    </thead>

                    <tbody>

                        {filteredLoans.length === 0 ? (
                            <tr>
                                <td colSpan="10" className="loan-empty">
                                    No loans found.
                                </td>
                            </tr>
                        ) : (
                            filteredLoans.map(loan => (
                                <tr key={loan.loan_id}>

                                    <td>#{loan.loan_id}</td>

                                    <td>{loan.borrower_name}</td>

                                    <td>{loan.university_id}</td>

                                    <td>{loan.borrower_type}</td>

                                    <td>
                                        <strong>{loan.book_title}</strong>
                                        <small>{loan.barcode}</small>
                                    </td>

                                    <td>
                                        {new Date(loan.issued_at).toLocaleDateString()}
                                    </td>

                                    <td>
                                        {new Date(loan.due_date).toLocaleDateString()}
                                    </td>

                                    <td>
                                        {loan.returned_at
                                            ? new Date(loan.returned_at).toLocaleDateString()
                                            : "-"}
                                    </td>

                                    <td>
                                        <span
                                            className={`loan-status ${loan.loan_status.toLowerCase()}`}
                                        >
                                            {loan.loan_status}
                                        </span>
                                    </td>

                                    <td>
                                        {loan.loan_status === "Returned" ? (
                                            "-"
                                        ) : (
                                            <div className="loan-actions">

                                                <button
                                                    onClick={() => openReturnModal(loan.loan_id)}
                                                >
                                                    Return
                                                </button>

                                                {loan.loan_status === "Active" && (
                                                    <button
                                                        onClick={() => openReissueModal(loan.loan_id)}
                                                    >
                                                        Reissue
                                                    </button>
                                                )}

                                            </div>
                                        )}
                                    </td>

                                </tr>
                            ))
                        )}

                    </tbody>

                </table>

            </div>

            {modal && (
                <div
                    className="loan-modal-overlay"
                    onClick={closeModal}
                >
                    <div
                        className="loan-modal"
                        onClick={(e) => e.stopPropagation()}
                    >

                        <button
                            className="loan-modal-close"
                            onClick={closeModal}
                            disabled={processing}
                        >
                            ×
                        </button>

                        {modal.type === "return" ? (
                            <>
                                <h2>Return Book</h2>

                                <p>
                                    Are you sure you want to return Loan #{modal.loanId}?
                                </p>

                                <div className="damage-question">
                                    <h3>Is the returned book damaged?</h3>

                                    <div className="damage-options">

                                        <button
                                            className={!damaged ? "selected" : ""}
                                            onClick={() => setDamaged(false)}
                                            disabled={processing}
                                        >
                                            No, Not Damaged
                                        </button>

                                        <button
                                            className={damaged ? "selected damaged" : ""}
                                            onClick={() => setDamaged(true)}
                                            disabled={processing}
                                        >
                                            Yes, Damaged
                                        </button>

                                    </div>
                                </div>

                                {damaged && (
                                    <p className="damage-warning">
                                        This book will be marked as damaged.
                                    </p>
                                )}

                                <div className="loan-modal-actions">
                                    <button
                                        className="modal-cancel-btn"
                                        onClick={closeModal}
                                        disabled={processing}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        className="modal-confirm-btn"
                                        onClick={handleReturn}
                                        disabled={processing}
                                    >
                                        {processing ? "Processing..." : "Confirm Return"}
                                    </button>
                                </div>
                            </>
                        ) : (
                            <>
                                <h2>Reissue Book</h2>

                                <p>
                                    Are you sure you want to reissue Loan #{modal.loanId}?
                                </p>

                                <p>
                                    The current loan will be closed and a new loan record will be created.
                                </p>

                                <div className="loan-modal-actions">
                                    <button
                                        className="modal-cancel-btn"
                                        onClick={closeModal}
                                        disabled={processing}
                                    >
                                        Cancel
                                    </button>

                                    <button
                                        className="modal-confirm-btn"
                                        onClick={handleReissue}
                                        disabled={processing}
                                    >
                                        {processing ? "Processing..." : "Confirm Reissue"}
                                    </button>
                                </div>
                            </>
                        )}

                    </div>
                </div>
            )}

        </div>
    );
}

export default ManageLoans;
