import { apiRequest, apiUrl } from "./api";

function normalizeText(value = "") {
    return String(value)
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/c\s*\+\+/gi, "cplusplus")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "");
}

function getBookKey(book) {
    return String(book.book_id || `${normalizeText(book.title)}:${(book.authors || []).join(",")}`);
}

export function getOpenLibrarySearchUrl(book) {
    const query = [book.title, ...(book.authors || [])].filter(Boolean).join(" ");
    return `https://openlibrary.org/search?q=${encodeURIComponent(query)}`;
}

const recordCache = new Map();
const detailsCache = new Map();

function authorNameMatches(requestedName, recordName) {
    const requested = normalizeText(requestedName);
    const record = normalizeText(recordName);
    if (!requested || !record) return false;
    if (requested === record || requested.includes(record) || record.includes(requested)) return true;

    const requestedParts = requestedName.trim().split(/\s+/);
    const recordParts = recordName.trim().split(/\s+/);
    const requestedFirst = normalizeText(requestedParts[0] || "");
    const requestedLast = normalizeText(requestedParts[requestedParts.length - 1] || "");
    const recordFirst = normalizeText(recordParts[0] || "");
    const recordLast = normalizeText(recordParts[recordParts.length - 1] || "");
    return requestedFirst === recordFirst && requestedLast === recordLast;
}

async function findOpenLibraryRecord(book) {
    const cacheKey = getBookKey(book);
    if (!recordCache.has(cacheKey)) {
        const request = (async () => {
            const requestedTitle = normalizeText(book.title);
            const requestedAuthors = (book.authors || []).map(normalizeText);
            const findBestCandidate = (records) => {
                const titleCandidates = (records || [])
                    .map((record) => {
                        const title = normalizeText(record.title);
                        const titleExact = title === requestedTitle;
                        const titleNear = title.startsWith(requestedTitle) || requestedTitle.startsWith(title);
                        const recordAuthors = record.author_name || [];
                        const authorMatch = !recordAuthors.length || !requestedAuthors.length
                            || (book.authors || []).some((author) =>
                                recordAuthors.some((recordAuthor) => authorNameMatches(author, recordAuthor))
                            );
                        return { record, titleExact, titleNear, authorMatch };
                    })
                    .filter((candidate) => candidate.titleExact || candidate.titleNear);
                const authorMatches = titleCandidates.filter((candidate) => candidate.authorMatch);
                const exactTitleFallbacks = titleCandidates.filter((candidate) => candidate.titleExact);
                return (authorMatches.length ? authorMatches : exactTitleFallbacks)
                    .sort((left, right) =>
                        Number(Boolean(right.record.cover_i)) - Number(Boolean(left.record.cover_i))
                        || Number(right.titleExact) - Number(left.titleExact)
                    )[0]?.record || null;
            };

            const fields = "key,title,author_name,cover_i,edition_key,first_publish_year";
            const search = async (params) => {
                return apiRequest(`/borrower/open-library/search?${new URLSearchParams({
                    ...params,
                    fields,
                    limit: "25"
                }).toString()}`);
            };

            const exactSearch = await search({
                title: book.title,
                ...(book.authors?.[0] ? { author: book.authors[0] } : {})
            });
            const exactMatch = findBestCandidate(exactSearch.docs);
            if (exactMatch?.cover_i) return exactMatch;

            const broadSearch = await search({
                q: [
                    book.title.replace(/[^\p{L}\p{N}]+/gu, " "),
                    ...(book.authors || []).map((author) =>
                        author.trim().split(/\s+/).pop()
                    )
                ].join(" ")
            });
            return findBestCandidate(broadSearch.docs) || exactMatch;
        })();
        recordCache.set(cacheKey, request);
    }

    try {
        return await recordCache.get(cacheKey);
    } catch (error) {
        recordCache.delete(cacheKey);
        throw error;
    }
}

export async function getOpenLibraryCoverUrl(book) {
    const record = await findOpenLibraryRecord(book);
    return record?.cover_i
        ? apiUrl(`/borrower/open-library/covers/${record.cover_i}`)
        : "";
}

export async function getOpenLibraryDetails(book) {
    const record = await findOpenLibraryRecord(book);
    if (!record?.key) {
        return { description: "", subjects: [], sourceUrl: getOpenLibrarySearchUrl(book) };
    }

    const cacheKey = record.key;
    if (!detailsCache.has(cacheKey)) {
        const request = (async () => {
            const workId = record.key.match(/^\/works\/(OL\d+W)$/)?.[1];
            if (!workId) throw new Error("Book details are temporarily unavailable.");
            const work = await apiRequest(`/borrower/open-library/works/${workId}`);
            const description = typeof work.description === "string"
                ? work.description
                : work.description?.value || "";
            const subjects = (work.subjects || []).filter((subject) => typeof subject === "string").slice(0, 8);

            return {
                description: description.slice(0, 1200),
                subjects,
                sourceUrl: getOpenLibrarySearchUrl(book)
            };
        })();
        detailsCache.set(cacheKey, request);
    }

    try {
        return await detailsCache.get(cacheKey);
    } catch (error) {
        detailsCache.delete(cacheKey);
        throw error;
    }
}

export function normalizeBookTitle(value) {
    return normalizeText(value);
}
