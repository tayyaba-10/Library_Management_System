
import { useState } from "react";

function ReissueBooks() {
    const [loanId, setLoanId] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleReissue = async (e) => {
        e.preventDefault();

        setMessage("");
        setError("");
        setLoading(true);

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
                        loan_id: loanId
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not reissue book.");
            }

            setMessage(
                `Book reissued successfully! New Loan ID: ${data.new_loan_id}`
            );

            setLoanId("");

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="reissue-page">
            <div className="reissue-card">
                <h1>Reissue Books</h1>

                <p className="reissue-description">
                    Enter the current loan ID to renew the book.
                </p>

                <form onSubmit={handleReissue}>
                    <div className="reissue-form-group">
                        <label>Current Loan ID</label>

                        <input
                            type="number"
                            min="1"
                            value={loanId}
                            onChange={(e) => setLoanId(e.target.value)}
                            placeholder="Enter loan ID"
                            required
                        />
                    </div>

                    <button type="submit" disabled={loading}>
                        {loading ? "Processing..." : "Reissue Book"}
                    </button>
                </form>

                {message && (
                    <p className="reissue-success">{message}</p>
                )}

                {error && (
                    <p className="reissue-error">{error}</p>
                )}
            </div>
        </div>
    );
}

export default ReissueBooks;
