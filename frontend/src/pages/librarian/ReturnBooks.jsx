
import { useCallback, useState } from "react";
import BarcodeScanner from "../../components/BarcodeScanner";

function ReturnBooks() {
    const [loanId, setLoanId] = useState("");
    const [barcode, setBarcode] = useState("");
    const [barcodeMatches, setBarcodeMatches] = useState([]);
    const [lookupLoading, setLookupLoading] = useState(false);
    const [damaged, setDamaged] = useState(false);
    const [message, setMessage] = useState("");
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);

    const handleBarcodeScan = useCallback((value) => {
        setBarcode(value);
        setBarcodeMatches([]);
    }, []);

    const lookupBarcode = async () => {
        setError("");
        setMessage("");
        setLookupLoading(true);
        try {
            const token = localStorage.getItem("token");
            const response = await fetch(
                `http://localhost:5000/api/librarian/barcode/${encodeURIComponent(barcode.trim())}/active-loans`,
                { headers: { Authorization: `Bearer ${token}` } }
            );
            const data = await response.json();
            if (!response.ok) throw new Error(data.message || "Could not look up this barcode.");
            setBarcodeMatches(data.loans);
            if (!data.loans.length) setError("No active loans were found for this title.");
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLookupLoading(false);
        }
    };

    const handleReturn = async (e) => {
        e.preventDefault();

        setMessage("");
        setError("");
        setLoading(true);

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
                        loan_id: loanId,
                        damaged: damaged
                    })
                }
            );

            const data = await response.json();

            if (!response.ok) {
                throw new Error(data.message || "Could not return book.");
            }

            setMessage(
                `Book returned successfully! Late fee: Rs. ${data.late_fee}`
            );

            setLoanId("");
            setBarcode("");
            setBarcodeMatches([]);
            setDamaged(false);

        } catch (err) {
            setError(err.message);
        } finally {
            setLoading(false);
        }
    };

    return (
        <div className="return-page">
            <div className="return-card">
                <h1>Return Books</h1>

                <p className="return-description">
                    Enter the loan ID to process a book return.
                </p>

                <form onSubmit={handleReturn}>
                    <div className="return-form-group">
                        <label>Find active loan using the title barcode</label>
                        <input
                            type="text"
                            inputMode="numeric"
                            maxLength="13"
                            value={barcode}
                            onChange={(event) => setBarcode(event.target.value)}
                            placeholder="Scan or enter the 13-digit barcode"
                        />
                        <BarcodeScanner onScan={handleBarcodeScan} />
                        <button type="button" className="button-outline" onClick={lookupBarcode} disabled={lookupLoading || !barcode.trim()}>
                            {lookupLoading ? "Looking up…" : "Find active loans"}
                        </button>
                    </div>

                    {barcodeMatches.length > 0 && (
                        <div className="barcode-loan-results" aria-label="Loans matching barcode">
                            <strong>Select the copy being returned:</strong>
                            {barcodeMatches.map((loan) => (
                                <button
                                    type="button"
                                    className={String(loanId) === String(loan.loan_id) ? "selected" : ""}
                                    key={loan.loan_id}
                                    onClick={() => setLoanId(String(loan.loan_id))}
                                >
                                    <span>{loan.book_title} · {loan.borrower_name} ({loan.borrower_type})</span>
                                    <small>Loan #{loan.loan_id} · ID {loan.university_id} · Due {new Date(`${loan.due_date}T00:00:00`).toLocaleDateString()}</small>
                                </button>
                            ))}
                        </div>
                    )}

                    <div className="return-form-group">
                        <label htmlFor="return-loan-id">Selected loan ID</label>
                        <input
                            id="return-loan-id"
                            type="number"
                            min="1"
                            value={loanId}
                            onChange={(e) => setLoanId(e.target.value)}
                            placeholder="Choose a loan above or enter the loan ID"
                            required
                        />
                    </div>

                    <div className="return-checkbox">
                        <input
                            type="checkbox"
                            id="damaged"
                            checked={damaged}
                            onChange={(e) => setDamaged(e.target.checked)}
                        />

                        <label htmlFor="damaged">
                            Book returned in damaged condition
                        </label>
                    </div>

                    <button type="submit" disabled={loading}>
                        {loading ? "Processing..." : "Return Book"}
                    </button>
                </form>

                {message && (
                    <p className="return-success">{message}</p>
                )}

                {error && (
                    <p className="return-error">{error}</p>
                )}
            </div>
        </div>
    );
}

export default ReturnBooks;
