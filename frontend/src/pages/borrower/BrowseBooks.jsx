import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { apiRequest } from "../../api";
import { getOpenLibraryDetails, getOpenLibrarySearchUrl, normalizeBookTitle } from "../../bookMetadata";
import BookCover from "../../components/BookCover";

const SUBJECTS = [
    "biography",
    "computer science",
    "fantasy",
    "fiction",
    "history",
    "mystery",
    "romance",
    "science",
    "science fiction",
    "psychology"
];

const EMPTY_FILTERS = {
    search: "",
    author: "",
    publisher: "",
    country: "",
    yearFrom: "",
    yearTo: "",
    available: "",
    subject: ""
};

function getViewerRole() {
    try {
        return JSON.parse(localStorage.getItem("user") || "null")?.role?.toLowerCase();
    } catch {
        return "";
    }
}

async function fetchOpenLibrarySubjectBooks(subject) {
    const data = await apiRequest(`/borrower/open-library/search?${new URLSearchParams({
        subject,
        limit: "1000"
    }).toString()}`);
    return data.docs || [];
}

function authorMatches(localAuthors, externalAuthors = []) {
    if (!externalAuthors.length || !localAuthors.length) return true;
    return localAuthors.some((localAuthor) => externalAuthors.some((externalAuthor) => {
        const local = normalizeBookTitle(localAuthor);
        const external = normalizeBookTitle(externalAuthor);
        const localLastName = normalizeBookTitle(localAuthor.trim().split(/\s+/).pop());
        const externalLastName = normalizeBookTitle(externalAuthor.trim().split(/\s+/).pop());
        return local === external || local.includes(external) || external.includes(local)
            || (localLastName && localLastName === externalLastName);
    }));
}

async function fetchCatalogue(filters, page) {
    const params = new URLSearchParams({
        page: String(filters.subject ? 1 : page),
        pageSize: filters.subject ? "500" : "24"
    });
    for (const [key, value] of Object.entries(filters)) {
        if (key !== "subject" && value) params.set(key, value);
    }

    if (filters.subject) {
        const externalBooks = await fetchOpenLibrarySubjectBooks(filters.subject);
        if (externalBooks.length === 0) {
            return { books: [], page, pageSize: 24, total: 0 };
        }
        const catalogue = await apiRequest(`/borrower/catalogue?${params.toString()}`);
        const matches = catalogue.books.filter((book) =>
            externalBooks.some((externalBook) =>
                normalizeBookTitle(externalBook.title) === normalizeBookTitle(book.title)
                    && authorMatches(book.authors, externalBook.author_name)
            )
        );
        const offset = (page - 1) * 24;
        return {
            books: matches.slice(offset, offset + 24),
            page,
            pageSize: 24,
            total: matches.length
        };
    }
    return apiRequest(`/borrower/catalogue?${params.toString()}`);
}

function BrowseBooks() {
    const isAdminPreview = getViewerRole() === "admin";
    const [searchParams, setSearchParams] = useSearchParams();
    const [filters, setFilters] = useState(EMPTY_FILTERS);
    const [draftFilters, setDraftFilters] = useState(EMPTY_FILTERS);
    const [filterOptions, setFilterOptions] = useState({
        authors: [],
        publishers: [],
        countries: [],
        years: {}
    });
    const [catalogue, setCatalogue] = useState({ books: [], page: 1, pageSize: 24, total: 0 });
    const [favouriteIds, setFavouriteIds] = useState([]);
    const [page, setPage] = useState(1);
    const [loading, setLoading] = useState(true);
    const [busyBookId, setBusyBookId] = useState(null);
    const [error, setError] = useState("");
    const [catalogueError, setCatalogueError] = useState("");
    const [catalogueRetry, setCatalogueRetry] = useState(0);
    const [message, setMessage] = useState("");
    const [selectedBook, setSelectedBook] = useState(null);
    const [openLibraryDetails, setOpenLibraryDetails] = useState(null);
    const [detailsLoading, setDetailsLoading] = useState(false);

    useEffect(() => {
        let active = true;
        apiRequest("/borrower/catalogue/filter-options")
            .then((data) => {
                if (active) setFilterOptions(data);
            })
            .catch((requestError) => {
                if (active) setError(requestError.message);
            });
        if (!isAdminPreview) {
            apiRequest("/borrower/me/favourites")
                .then((data) => {
                    if (active) setFavouriteIds(data.map((book) => book.book_id));
                })
                .catch((requestError) => {
                    if (active) setError(requestError.message);
                });
        }
        return () => {
            active = false;
        };
    }, [isAdminPreview]);

    useEffect(() => {
        let active = true;
        fetchCatalogue(filters, page)
            .then((data) => {
                if (active) {
                    setCatalogue(data);
                    setCatalogueError("");
                }
            })
            .catch((requestError) => {
                if (active) setCatalogueError(requestError.message);
            })
            .finally(() => {
                if (active) setLoading(false);
            });
        return () => {
            active = false;
        };
    }, [filters, page, catalogueRetry]);

    useEffect(() => {
        const bookId = searchParams.get("book");
        if (!bookId) return undefined;

        let active = true;
        const loadLinkedBook = async () => {
            setDetailsLoading(true);
            setError("");
            try {
                const book = await apiRequest(`/borrower/catalogue/${bookId}`);
                if (!active) return;
                setSelectedBook(book);
                setOpenLibraryDetails(await getOpenLibraryDetails(book));
            } catch (requestError) {
                if (active) setError(requestError.message);
            } finally {
                if (active) setDetailsLoading(false);
            }
        };
        loadLinkedBook();
        return () => {
            active = false;
        };
    }, [searchParams, setSearchParams]);

    const totalPages = Math.max(1, Math.ceil(catalogue.total / catalogue.pageSize));
    const favouriteSet = useMemo(() => new Set(favouriteIds), [favouriteIds]);

    const updateDraft = (event) => {
        setDraftFilters((current) => ({ ...current, [event.target.name]: event.target.value }));
    };

    const applyFilters = (event) => {
        event.preventDefault();
        setError("");
        setLoading(true);
        setPage(1);
        setFilters({ ...draftFilters });
    };

    const clearFilters = () => {
        const emptyFilters = { ...EMPTY_FILTERS };
        setDraftFilters(emptyFilters);
        setFilters(emptyFilters);
        setPage(1);
        setLoading(true);
        setError("");
    };

    const retryCatalogue = () => {
        setLoading(true);
        setCatalogueRetry((current) => current + 1);
    };

    const openBookDetails = async (book) => {
        setSelectedBook(book);
        setOpenLibraryDetails(null);
        setDetailsLoading(true);
        setError("");
        try {
            setOpenLibraryDetails(await getOpenLibraryDetails(book));
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setDetailsLoading(false);
        }
    };

    const closeBookDetails = () => {
        setSelectedBook(null);
        if (searchParams.has("book")) {
            const nextParams = new URLSearchParams(searchParams);
            nextParams.delete("book");
            setSearchParams(nextParams, { replace: true });
        }
    };

    const toggleFavourite = async (book) => {
        setBusyBookId(book.book_id);
        setError("");
        try {
            const isSaved = favouriteSet.has(book.book_id);
            const result = await apiRequest(`/borrower/me/favourites/${book.book_id}`, {
                method: isSaved ? "DELETE" : "POST"
            });
            setFavouriteIds((current) => isSaved
                ? current.filter((id) => id !== book.book_id)
                : [...current, book.book_id]);
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusyBookId(null);
        }
    };

    const reserveBook = async (book) => {
        setBusyBookId(book.book_id);
        setError("");
        try {
            const result = await apiRequest("/borrower/me/reservations", {
                method: "POST",
                body: JSON.stringify({ book_id: book.book_id })
            });
            setMessage(result.message);
        } catch (requestError) {
            setError(requestError.message);
        } finally {
            setBusyBookId(null);
        }
    };

    const pageTitle = catalogue.total === 1 ? "1 book" : `${catalogue.total} books`;

    return (
        <main className="borrower-page">
            <header className="borrower-page-heading">
                <div>
                    <span className="eyebrow">THE UNIVERSITY COLLECTION</span>
                    <h1>Find your next read</h1>
                    <p>Search the catalogue, discover a cover, and keep track of books you want to borrow.</p>
                </div>
                <div className="catalogue-count">{pageTitle}<span>in the catalogue</span></div>
            </header>

            {message && (
                <div className="app-alert success" role="status">
                    {message}<button onClick={() => setMessage("")} aria-label="Dismiss message">×</button>
                </div>
            )}
            {error && (
                <div className="app-alert error" role="alert">
                    {error}<button onClick={() => setError("")} aria-label="Dismiss error">×</button>
                </div>
            )}
            {isAdminPreview && (
                <div className="app-alert info" role="status">
                    Read-only member catalogue preview. Personal loans and saved books are only shown to their account owners.
                </div>
            )}

            <form className="catalogue-filters" onSubmit={applyFilters}>
                <label className="catalogue-search">
                    <span>Search title, author, publisher, or ISBN</span>
                    <input
                        name="search"
                        type="search"
                        value={draftFilters.search}
                        onChange={updateDraft}
                        placeholder="Try a title or author..."
                    />
                </label>
                <div className="catalogue-filter-grid">
                    <label>
                        <span>Author</span>
                        <select name="author" value={draftFilters.author} onChange={updateDraft}>
                            <option value="">All authors</option>
                            {filterOptions.authors.map((author) => <option key={author}>{author}</option>)}
                        </select>
                    </label>
                    <label>
                        <span>Publisher</span>
                        <select name="publisher" value={draftFilters.publisher} onChange={updateDraft}>
                            <option value="">All publishers</option>
                            {filterOptions.publishers.map((publisher) => <option key={publisher}>{publisher}</option>)}
                        </select>
                    </label>
                    <label>
                        <span>Author country</span>
                        <select name="country" value={draftFilters.country} onChange={updateDraft}>
                            <option value="">All countries</option>
                            {filterOptions.countries.map((country) => <option key={country}>{country}</option>)}
                        </select>
                    </label>
                    <label>
                        <span>Open Library subject</span>
                        <select name="subject" value={draftFilters.subject} onChange={updateDraft}>
                            <option value="">All subjects</option>
                            {SUBJECTS.map((subject) => <option key={subject} value={subject}>{subject}</option>)}
                        </select>
                    </label>
                    <label>
                        <span>Published from</span>
                        <input
                            name="yearFrom"
                            type="number"
                            min={filterOptions.years.min_year || 1000}
                            max={filterOptions.years.max_year || 2100}
                            value={draftFilters.yearFrom}
                            onChange={updateDraft}
                            placeholder="Year"
                        />
                    </label>
                    <label>
                        <span>Published to</span>
                        <input
                            name="yearTo"
                            type="number"
                            min={filterOptions.years.min_year || 1000}
                            max={filterOptions.years.max_year || 2100}
                            value={draftFilters.yearTo}
                            onChange={updateDraft}
                            placeholder="Year"
                        />
                    </label>
                    <label>
                        <span>Availability</span>
                        <select name="available" value={draftFilters.available} onChange={updateDraft}>
                            <option value="">Any status</option>
                            <option value="true">Available now</option>
                            <option value="false">Unavailable</option>
                        </select>
                    </label>
                    <div className="catalogue-filter-actions">
                        <button className="button-primary" type="submit">Apply filters</button>
                        <button className="button-quiet" type="button" onClick={clearFilters}>Clear</button>
                    </div>
                </div>
            </form>

            {loading ? (
                <div className="catalogue-loading">Finding books in the catalogue…</div>
            ) : catalogueError ? (
                <section className="empty-state">
                    <h2>The catalogue couldn't be loaded</h2>
                    <p>{catalogueError}</p>
                    <button className="button-primary" onClick={retryCatalogue}>Try again</button>
                </section>
            ) : catalogue.books.length === 0 ? (
                <section className="empty-state">
                    <span className="empty-state-icon">⌕</span>
                    <h2>No books match those filters</h2>
                    <p>Try clearing a filter or searching for a different title or author.</p>
                    <button className="button-primary" onClick={clearFilters}>Clear filters</button>
                </section>
            ) : (
                <>
                    <section className="book-grid" aria-label="Books">
                        {catalogue.books.map((book) => {
                            const saved = favouriteSet.has(book.book_id);
                            return (
                                <article className="book-card" key={book.book_id}>
                                    <button className="book-card-cover-button" onClick={() => openBookDetails(book)} aria-label={`View details for ${book.title}`}>
                                        <BookCover bookId={book.book_id} title={book.title} authors={book.authors} />
                                    </button>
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
                                            <button className="button-primary" onClick={() => openBookDetails(book)}>Details</button>
                                            {!isAdminPreview && <button
                                                className={`icon-action ${saved ? "saved" : ""}`}
                                                onClick={() => toggleFavourite(book)}
                                                disabled={busyBookId === book.book_id}
                                                aria-label={saved ? `Remove ${book.title} from saved books` : `Save ${book.title}`}
                                                title={saved ? "Remove saved book" : "Save book"}
                                            >{saved ? "♥" : "♡"}</button>}
                                            {!isAdminPreview && book.available_quantity === 0 && (
                                                <button
                                                    className="button-outline"
                                                    onClick={() => reserveBook(book)}
                                                    disabled={busyBookId === book.book_id}
                                                >
                                                    Reserve
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </section>

                    <nav className="catalogue-pagination" aria-label="Catalogue pages">
                        <button
                            className="button-outline"
                            onClick={() => { setLoading(true); setPage((current) => Math.max(1, current - 1)); }}
                            disabled={page <= 1}
                        >Previous</button>
                        <span>Page {page} of {totalPages}</span>
                        <button
                            className="button-outline"
                            onClick={() => { setLoading(true); setPage((current) => Math.min(totalPages, current + 1)); }}
                            disabled={page >= totalPages}
                        >Next</button>
                    </nav>
                </>
            )}

            {selectedBook && (
                <div className="app-modal-backdrop" onClick={closeBookDetails}>
                    <section className="book-detail-modal" role="dialog" aria-modal="true" aria-labelledby="book-detail-title" onClick={(event) => event.stopPropagation()}>
                        <button className="modal-close" onClick={closeBookDetails} aria-label="Close book details">×</button>
                        <BookCover key={selectedBook.book_id} bookId={selectedBook.book_id} title={selectedBook.title} authors={selectedBook.authors} className="book-detail-cover" />
                        <div className="book-detail-content">
                            <span className="eyebrow">CATALOGUE DETAILS</span>
                            <h2 id="book-detail-title">{selectedBook.title}</h2>
                            <p className="book-detail-authors">{selectedBook.authors.join(", ") || "Author unavailable"}</p>
                            <dl className="book-detail-list">
                                <div><dt>Published</dt><dd>{selectedBook.publication_year || "Not listed"}</dd></div>
                                <div><dt>Publisher</dt><dd>{selectedBook.publisher || "Not listed"}</dd></div>
                                <div><dt>ISBN</dt><dd>{selectedBook.isbn13}</dd></div>
                                <div><dt>Author country</dt><dd>{selectedBook.author_countries.join(", ") || "Not listed"}</dd></div>
                                <div><dt>Availability</dt><dd>{selectedBook.available_quantity} of {selectedBook.quantity} copies available</dd></div>
                            </dl>
                            <h3>Summary</h3>
                            {selectedBook.summary ? (
                                <p className="book-description">{selectedBook.summary}</p>
                            ) : detailsLoading ? (
                                <p>Looking up book details…</p>
                            ) : openLibraryDetails?.description ? (
                                <p className="book-description">{openLibraryDetails.description}</p>
                            ) : (
                                <p className="book-description">No description is available for this title.</p>
                            )}
                            {openLibraryDetails?.subjects?.length > 0 && (
                                <div className="book-subjects">
                                    {openLibraryDetails.subjects.map((subject) => <span key={subject}>{subject}</span>)}
                                </div>
                            )}
                            <a className="open-library-link" href={openLibraryDetails?.sourceUrl || getOpenLibrarySearchUrl(selectedBook)} target="_blank" rel="noreferrer">
                                Find this title on Open Library
                            </a>
                            {!isAdminPreview && selectedBook.available_quantity === 0 && (
                                <button
                                    className="button-primary"
                                    onClick={() => reserveBook(selectedBook)}
                                    disabled={busyBookId === selectedBook.book_id}
                                >Reserve this title</button>
                            )}
                        </div>
                    </section>
                </div>
            )}
        </main>
    );
}

export default BrowseBooks;
