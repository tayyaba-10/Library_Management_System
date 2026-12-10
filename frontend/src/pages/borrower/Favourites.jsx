import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiRequest } from "../../api";
import BookCover from "../../components/BookCover";

function Favourites() {
    const [books, setBooks] = useState([]);
    const [loading, setLoading] = useState(true);
    const [busyBookId, setBusyBookId] = useState(null);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");
    const [retry, setRetry] = useState(0);

    useEffect(() => {
        let active = true;
        apiRequest("/borrower/me/favourites")
            .then((data) => {
                if (active) setBooks(data);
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

    const removeBook = async (book) => {
        setBusyBookId(book.book_id);
        setError("");
        try {
            const result = await apiRequest(`/borrower/me/favourites/${book.book_id}`, {
                method: "DELETE"
            });
            setBooks((current) => current.filter((item) => item.book_id !== book.book_id));
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusyBookId(null);
        }
    };

    return (
        <main className="borrower-page">
            <header className="borrower-page-heading">
                <div>
                    <span className="eyebrow">YOUR ACCOUNT</span>
                    <h1>Saved books</h1>
                    <p>A personal shortlist of titles you may want to borrow.</p>
                </div>
                <div className="catalogue-count">{books.length}<span>saved titles</span></div>
            </header>

            {message && <div className="app-alert success" role="status">{message}<button onClick={() => setMessage("")} aria-label="Dismiss message">×</button></div>}
            {error && books.length > 0 && <div className="app-alert error" role="alert">{error}</div>}

            {loading ? (
                <div className="catalogue-loading">Loading your saved books…</div>
            ) : error && books.length === 0 ? (
                <section className="empty-state">
                    <h2>Saved books couldn't be loaded</h2>
                    <p>{error}</p>
                    <button className="button-primary" onClick={retryLoad}>Try again</button>
                </section>
            ) : books.length === 0 ? (
                <section className="empty-state">
                    <span className="empty-state-icon">♡</span>
                    <h2>Your saved list is empty</h2>
                    <p>Save a book from the catalogue and it will appear here.</p>
                    <Link className="button-primary link-button" to="/books">Browse books</Link>
                </section>
            ) : (
                <section className="book-grid" aria-label="Saved books">
                    {books.map((book) => (
                        <article className="book-card" key={book.book_id}>
                            <Link className="book-card-cover-button" to={`/books?book=${book.book_id}`} aria-label={`View ${book.title}`}>
                                <BookCover bookId={book.book_id} title={book.title} authors={book.authors} />
                            </Link>
                            <div className="book-card-content">
                                <div className="book-card-meta">
                                    <span>{book.publication_year || "Year unavailable"}</span>
                                    <span className={`availability-pill ${book.available_quantity > 0 ? "available" : "unavailable"}`}>
                                        {book.available_quantity > 0 ? "Available" : "On loan"}
                                    </span>
                                </div>
                                <h2>{book.title}</h2>
                                <p className="book-author">{book.authors.join(", ") || "Author unavailable"}</p>
                                <p className="book-publisher">{book.publisher || "Publisher unavailable"}</p>
                                {book.summary && <p className="book-summary-preview">{book.summary}</p>}
                                <div className="book-card-actions">
                                    <Link className="button-primary link-button" to={`/books?book=${book.book_id}`}>Details</Link>
                                    <button
                                        className="button-outline danger-outline"
                                        onClick={() => removeBook(book)}
                                        disabled={busyBookId === book.book_id}
                                    >
                                        {busyBookId === book.book_id ? "Removing…" : "Remove"}
                                    </button>
                                </div>
                            </div>
                        </article>
                    ))}
                </section>
            )}
        </main>
    );
}

export default Favourites;
