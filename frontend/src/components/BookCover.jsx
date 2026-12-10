import { useEffect, useState } from "react";
import { getOpenLibraryCoverUrl } from "../bookMetadata";

function BookCover({ bookId, title, authors = [], className = "" }) {
    const [resolvedCover, setResolvedCover] = useState({ key: "", url: "", failed: false });
    const [failedKey, setFailedKey] = useState("");
    const authorKey = authors.join("|");
    const cacheKey = `${bookId || title}:${authorKey}`;

    useEffect(() => {
        let active = true;
        getOpenLibraryCoverUrl({ book_id: bookId, title, authors })
            .then((url) => {
                if (active) setResolvedCover({ key: cacheKey, url, failed: false });
            })
            .catch(() => {
                if (active) setResolvedCover({ key: cacheKey, url: "", failed: true });
            });
        return () => {
            active = false;
        };
    }, [bookId, title, authors, authorKey, cacheKey]);

    const isResolved = resolvedCover.key === cacheKey;
    const coverUrl = isResolved ? resolvedCover.url : "";
    const coverMessage = !isResolved
        ? "Finding the real cover…"
        : resolvedCover.failed
            ? "Cover lookup unavailable"
            : failedKey === cacheKey || !coverUrl
                ? "No verified cover found"
                : "";

    return (
        <div className={`book-cover ${className}`}>
            {coverUrl && failedKey !== cacheKey ? (
                <img
                    src={coverUrl}
                    alt={`Cover of ${title}`}
                    loading="lazy"
                    onError={() => setFailedKey(cacheKey)}
                />
            ) : (
                <div className="book-cover-unavailable" role="img" aria-label={`${title}: ${coverMessage}`}>
                    <span className="book-cover-placeholder-icon" aria-hidden="true">
                        <svg viewBox="0 0 32 32" focusable="false">
                            <path d="M4.5 6.5c4.2-1.3 7.9-.8 11.5 1.5v17c-3.6-2.3-7.3-2.8-11.5-1.5z" />
                            <path d="M27.5 6.5c-4.2-1.3-7.9-.8-11.5 1.5v17c3.6-2.3 7.3-2.8 11.5-1.5z" />
                            <path d="M8 11h4m-4 4h4m8-4h4m-4 4h4" />
                        </svg>
                    </span>
                    <span className="book-cover-placeholder-title">{title}</span>
                    <span className="book-cover-placeholder-status">{coverMessage}</span>
                </div>
            )}
        </div>
    );
}

export default BookCover;
