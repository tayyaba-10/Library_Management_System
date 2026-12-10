import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "../../api";

const EMPTY_NEW_BOOK = {
    isbn13: "",
    barcode: "",
    title: "",
    subtitle: "",
    ddc_number: "",
    author_mark: "",
    publication_year: "",
    publisher: "",
    price: "",
    quantity: "",
    authors: ""
};

function ManageBooks() {
    const [books, setBooks] = useState([]);
    const [search, setSearch] = useState("");
    const [editing, setEditing] = useState(null);
    const [copyTarget, setCopyTarget] = useState(null);
    const [copiesToAdd, setCopiesToAdd] = useState("1");
    const [page, setPage] = useState(1);
    const [newBook, setNewBook] = useState(EMPTY_NEW_BOOK);
    const [adding, setAdding] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [message, setMessage] = useState("");

    const loadBooks = useCallback(async () => {
        setLoading(true);
        setError("");
        try {
            setBooks(await apiRequest("/librarian/books"));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        let active = true;
        apiRequest("/librarian/books")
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
    }, []);

    const filteredBooks = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return books;
        return books.filter((book) => [
            book.title, book.isbn13, book.barcode, book.publisher, ...(book.authors || [])
        ].some((value) => String(value || "").toLowerCase().includes(query)));
    }, [books, search]);
    const pageSize = 24;
    const visibleBooks = filteredBooks.slice((page - 1) * pageSize, page * pageSize);
    const totalPages = Math.max(1, Math.ceil(filteredBooks.length / pageSize));

    const saveBook = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setMessage("");
        try {
            await apiRequest(`/librarian/books/${editing.book_id}`, {
                method: "PUT",
                body: JSON.stringify({
                    subtitle: editing.subtitle || "",
                    ddc_number: editing.ddc_number,
                    author_mark: editing.author_mark,
                    publication_year: editing.publication_year || null,
                    publisher: editing.publisher || "",
                    price: Number(editing.price)
                })
            });
            setMessage(`Details saved for “${editing.title}”. The title, ISBN, and barcode were not changed.`);
            setEditing(null);
            await loadBooks();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    };

    const addBook = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest("/librarian/books", {
                method: "POST",
                body: JSON.stringify({
                    ...newBook,
                    publication_year: newBook.publication_year || null,
                    price: Number(newBook.price),
                    quantity: Number(newBook.quantity),
                    authors: newBook.authors.split(",").map((author) => author.trim()).filter(Boolean)
                })
            });
            setMessage(`Book added to the catalogue${result.bookId ? ` (ID ${result.bookId})` : ""}.`);
            setNewBook(EMPTY_NEW_BOOK);
            setAdding(false);
            await loadBooks();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    };

    const addCopies = async (event) => {
        event.preventDefault();
        setSaving(true);
        setError("");
        setMessage("");
        try {
            const result = await apiRequest(`/librarian/books/${copyTarget.book_id}/copies`, {
                method: "POST",
                body: JSON.stringify({ copies: Number(copiesToAdd) })
            });
            setMessage(result.message);
            setCopyTarget(null);
            setCopiesToAdd("1");
            await loadBooks();
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setSaving(false);
        }
    };

    const updateField = (setter, field, value) => setter((current) => ({ ...current, [field]: value }));

    return (
        <main className="management-page catalogue-management-page">
            <header className="management-header">
                <div>
                    <span className="eyebrow">COLLECTION MANAGEMENT</span>
                    <h1>Browse the catalogue</h1>
                    <p>Find a title, inspect its details, and update editable catalogue information.</p>
                </div>
                <div className="management-header-actions">
                    <button className="management-secondary-button" onClick={loadBooks} disabled={loading}>Refresh</button>
                    <button className="management-primary-button" onClick={() => setAdding(true)}>Add a title</button>
                </div>
            </header>

            <section className="catalogue-management-stats">
                <article><span>Titles</span><strong>{books.length}</strong></article>
                <article><span>Copies available</span><strong>{books.reduce((sum, book) => sum + Number(book.available_quantity || 0), 0)}</strong></article>
                <article><span>Out of circulation</span><strong>{books.reduce((sum, book) => sum + Number(book.damaged_quantity || 0), 0)}</strong></article>
            </section>

            <label className="management-search">
                <span>Search titles, authors, publisher, ISBN, or barcode</span>
                <input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Start typing to filter the collection…" />
            </label>

            {message && <div className="management-notice management-success" role="status">{message}</div>}
            {error && <div className="management-notice management-error" role="alert">{error}</div>}

            {loading ? (
                <p className="management-loading">Loading catalogue…</p>
            ) : (
                <section className="librarian-book-grid" aria-label="Library catalogue">
                    {visibleBooks.length ? visibleBooks.map((book) => (
                        <article className="librarian-book-card" key={book.book_id}>
                            <div className="librarian-book-card-content">
                                <span className={`availability-pill ${book.available_quantity > 0 ? "" : "unavailable"}`}>
                                    {book.available_quantity} / {book.quantity} available
                                </span>
                                <h2>{book.title}</h2>
                                <p className="book-author">{book.authors.join(", ") || "Author not recorded"}</p>
                                <p className="book-publisher">{book.publisher || "Publisher not recorded"} · {book.publication_year || "Year unknown"}</p>
                                {book.book_summary && <p className="book-summary-preview">{book.book_summary}</p>}
                                <dl>
                                    <div><dt>ISBN</dt><dd>{book.isbn13}</dd></div>
                                    <div><dt>Barcode</dt><dd>{book.barcode}</dd></div>
                                    <div><dt>Classification</dt><dd>{book.ddc_number} {book.author_mark}</dd></div>
                                </dl>
                                <div className="management-row-actions">
                                    <button className="management-primary-button" onClick={() => setEditing({ ...book })}>Edit details</button>
                                    <button className="management-secondary-button" onClick={() => setCopyTarget(book)}>Add copies</button>
                                </div>
                            </div>
                        </article>
                    )) : (
                        <div className="empty-state"><h2>No titles found</h2><p>Try a different search or add a new catalogue title.</p></div>
                    )}
                </section>
            )}

            {!loading && filteredBooks.length > pageSize && (
                <nav className="catalogue-pagination" aria-label="Catalogue pages">
                    <button className="button-outline" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={page === 1}>Previous</button>
                    <span>Page {page} of {totalPages} · {filteredBooks.length} titles</span>
                    <button className="button-outline" onClick={() => setPage((current) => Math.min(totalPages, current + 1))} disabled={page === totalPages}>Next</button>
                </nav>
            )}

            {(editing || adding || copyTarget) && (
                <div className="management-modal-overlay" onClick={() => {
                    if (!saving) {
                        setEditing(null);
                        setAdding(false);
                        setCopyTarget(null);
                    }
                }}>
                    <section className="management-modal catalogue-edit-modal" role="dialog" aria-modal="true" aria-labelledby="book-modal-title" onClick={(event) => event.stopPropagation()}>
                        <button className="modal-close" onClick={() => { setEditing(null); setAdding(false); setCopyTarget(null); }} disabled={saving} aria-label="Close">×</button>
                        <span className="eyebrow">{adding ? "NEW TITLE" : copyTarget ? "INVENTORY" : `CATALOGUE ID ${editing.book_id}`}</span>
                        <h2 id="book-modal-title">{adding ? "Add a book" : copyTarget ? `Add copies of ${copyTarget.title}` : `Edit ${editing.title}`}</h2>
                        {copyTarget ? (
                            <form className="catalogue-edit-form" onSubmit={addCopies}>
                                <p className="profile-note">Inventory updates are recorded through the library procedure so availability and reservation holds stay correct.</p>
                                <label>Number of copies<input required type="number" min="1" step="1" max="1000" value={copiesToAdd} onChange={(event) => setCopiesToAdd(event.target.value)} /></label>
                                <div className="management-modal-actions">
                                    <button type="button" className="management-secondary-button" onClick={() => setCopyTarget(null)} disabled={saving}>Cancel</button>
                                    <button type="submit" className="management-primary-button" disabled={saving}>{saving ? "Saving…" : "Add copies"}</button>
                                </div>
                            </form>
                        ) : <form className="catalogue-edit-form" onSubmit={adding ? addBook : saveBook}>
                            {adding ? (
                                <>
                                    <label>Title<input required maxLength="200" value={newBook.title} onChange={(event) => updateField(setNewBook, "title", event.target.value)} /></label>
                                    <label>ISBN-13<input required maxLength="17" value={newBook.isbn13} onChange={(event) => updateField(setNewBook, "isbn13", event.target.value)} /></label>
                                    <label>Barcode (13 digits)<input required pattern="[0-9]{13}" maxLength="13" value={newBook.barcode} onChange={(event) => updateField(setNewBook, "barcode", event.target.value)} /></label>
                                    <label>Authors (comma-separated)<input required value={newBook.authors} onChange={(event) => updateField(setNewBook, "authors", event.target.value)} placeholder="Author One, Author Two" /></label>
                                    <label>Subtitle<input maxLength="200" value={newBook.subtitle} onChange={(event) => updateField(setNewBook, "subtitle", event.target.value)} /></label>
                                    <label>Publisher<input value={newBook.publisher} onChange={(event) => updateField(setNewBook, "publisher", event.target.value)} /></label>
                                    <label>Publication year<input type="number" min="1000" max="2100" value={newBook.publication_year} onChange={(event) => updateField(setNewBook, "publication_year", event.target.value)} /></label>
                                    <label>DDC number<input required value={newBook.ddc_number} onChange={(event) => updateField(setNewBook, "ddc_number", event.target.value)} /></label>
                                    <label>Author mark<input required value={newBook.author_mark} onChange={(event) => updateField(setNewBook, "author_mark", event.target.value)} /></label>
                                    <label>Price<input required type="number" min="0" step="0.01" value={newBook.price} onChange={(event) => updateField(setNewBook, "price", event.target.value)} /></label>
                                    <label>Starting copy count<input required type="number" min="1" step="1" value={newBook.quantity} onChange={(event) => updateField(setNewBook, "quantity", event.target.value)} /></label>
                                </>
                            ) : (
                                <>
                                    <div className="catalogue-locked-identifiers">
                                        <label>Title<input value={editing.title} readOnly /></label>
                                        <label>ISBN<input value={editing.isbn13} readOnly /></label>
                                        <label>Barcode<input value={editing.barcode} readOnly /></label>
                                    </div>
                                    <p className="profile-note">Title, ISBN, and barcode are fixed identifiers. Use “Add copies” from the book record to update inventory rather than editing stock numbers here.</p>
                                    <label>Subtitle<input maxLength="200" value={editing.subtitle || ""} onChange={(event) => updateField(setEditing, "subtitle", event.target.value)} /></label>
                                    <label>Publisher<input maxLength="100" value={editing.publisher || ""} onChange={(event) => updateField(setEditing, "publisher", event.target.value)} /></label>
                                    <label>Publication year<input type="number" min="1000" max="2100" value={editing.publication_year || ""} onChange={(event) => updateField(setEditing, "publication_year", event.target.value)} /></label>
                                    <label>DDC number<input required maxLength="20" value={editing.ddc_number || ""} onChange={(event) => updateField(setEditing, "ddc_number", event.target.value)} /></label>
                                    <label>Author mark<input required maxLength="50" value={editing.author_mark || ""} onChange={(event) => updateField(setEditing, "author_mark", event.target.value)} /></label>
                                    <label>Replacement price<input required type="number" min="0" step="0.01" value={editing.price} onChange={(event) => updateField(setEditing, "price", event.target.value)} /></label>
                                </>
                            )}
                            <div className="management-modal-actions">
                                <button type="button" className="management-secondary-button" onClick={() => { setEditing(null); setAdding(false); }} disabled={saving}>Cancel</button>
                                <button type="submit" className="management-primary-button" disabled={saving}>{saving ? "Saving…" : adding ? "Add to catalogue" : "Save details"}</button>
                            </div>
                        </form>}
                    </section>
                </div>
            )}
        </main>
    );
}

export default ManageBooks;
