
import { useState } from "react";
import BarcodeScanner from "../../components/BarcodeScanner";

function IssueBooks() {
    const [universityId, setUniversityId] = useState("");
    const [barcode, setBarcode] = useState("");
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleIssue = async (e) => {
        e.preventDefault();

        setMessage("");
        setError("");
        setLoading(true);

        try {
            const token = localStorage.getItem("token");

            const response = await fetch(
                "http://localhost:5000/api/librarian/issue-book",
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json",
                        Authorization: `Bearer ${token}`
                    },
                    body: JSON.stringify({
                        university_id: universityId,
                        barcode: barcode
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not issue book.");
            }

            setMessage(
                `Book issued successfully! Loan ID: ${data.loan_id}`
            );

            setUniversityId("");
            setBarcode("");

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="issue-page">
            <div className="issue-card">
                <h1>Issue Books</h1>
                <p className="issue-description">
                    Enter the borrower's university ID and scan the book barcode.
                </p>

                <form onSubmit={handleIssue}>
                    <div className="issue-form-group">
                        <label>University ID</label>
                        <input
                            type="text"
                            value={universityId}
                            onChange={(e) => setUniversityId(e.target.value)}
                            placeholder="Enter university ID"
                            required
                        />
                    </div>

                    <div className="issue-form-group">
                        <label>Book Barcode</label>
                        <input
                            type="text"
                            value={barcode}
                            onChange={(e) => setBarcode(e.target.value)}
                            placeholder="Enter or scan barcode"
                            required
                        />
                        <BarcodeScanner onScan={setBarcode} />
                    </div>

                    <button type="submit" disabled={loading}>
                        {loading ? "Issuing..." : "Issue Book"}
                    </button>
                </form>

                {message && <p className="issue-success">{message}</p>}
                {error && <p className="issue-error">{error}</p>}
            </div>
        </div>
    );
}

export default IssueBooks;
