const express = require("express");
const router = express.Router();

const pool = require("../config/db");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");

router.get("/open-library/covers/:coverId", async (req, res) => {
    if (!/^\d{1,12}$/.test(req.params.coverId)) {
        return res.status(400).json({ message: "Please provide a valid Open Library cover ID." });
    }

    try {
        const response = await fetch(
            `https://covers.openlibrary.org/b/id/${req.params.coverId}-L.jpg?default=false`,
            {
                signal: AbortSignal.timeout(8000),
                headers: { "User-Agent": "NorthstarUniversityLibrary/1.0" }
            }
        );
        const contentType = response.headers.get("content-type") || "";
        if (!response.ok || !/^image\/(jpeg|png|webp)$/i.test(contentType)) {
            console.error("Open Library cover fetch failed:", response.status, contentType);
            return res.status(404).json({ message: "This book cover is unavailable." });
        }

        const image = Buffer.from(await response.arrayBuffer());
        if (image.length === 0 || image.length > 6 * 1024 * 1024) {
            console.error("Open Library cover response had an invalid size:", image.length);
            return res.status(502).json({ message: "This book cover could not be loaded." });
        }

        res.set({
            "Cache-Control": "public, max-age=86400",
            "Content-Type": contentType,
            "X-Content-Type-Options": "nosniff"
        });
        res.send(image);
    } catch (error) {
        console.error("Open Library cover fetch error:", error);
        res.status(502).json({ message: "This book cover could not be loaded." });
    }
});

router.use(authMiddleware);

router.get("/open-library/search", async (req, res) => {
    const query = {};
    for (const key of ["title", "author", "q", "subject"]) {
        const value = String(req.query[key] || "").trim();
        if (value.length > 200) {
            return res.status(400).json({ message: "Open Library search terms must be 200 characters or fewer." });
        }
        if (value) query[key] = value;
    }

    if (!Object.keys(query).length) {
        return res.status(400).json({ message: "Provide a title, author, subject, or search query." });
    }

    const requestedLimit = Number(req.query.limit || 25);
    if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 1000) {
        return res.status(400).json({ message: "Open Library result limit must be between 1 and 1000." });
    }

    query.fields = "key,title,author_name,cover_i,edition_key,first_publish_year";
    query.limit = String(requestedLimit);
    const url = new URL("https://openlibrary.org/search.json");
    for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);

    try {
        const response = await fetch(url, {
            signal: AbortSignal.timeout(8000),
            headers: { "User-Agent": "NorthstarUniversityLibrary/1.0" }
        });
        if (!response.ok) {
            console.error("Open Library search failed:", response.status);
            return res.status(502).json({ message: "Open Library search is temporarily unavailable." });
        }

        res.set("Cache-Control", "private, max-age=86400");
        res.json(await response.json());
    } catch (error) {
        console.error("Open Library search error:", error);
        res.status(502).json({ message: "Open Library search is temporarily unavailable." });
    }
});

router.get("/open-library/works/:workId", async (req, res) => {
    if (!/^OL\d+W$/.test(req.params.workId)) {
        return res.status(400).json({ message: "Please provide a valid Open Library work ID." });
    }

    try {
        const response = await fetch(`https://openlibrary.org/works/${req.params.workId}.json`, {
            signal: AbortSignal.timeout(8000),
            headers: { "User-Agent": "NorthstarUniversityLibrary/1.0" }
        });
        if (!response.ok) {
            console.error("Open Library work lookup failed:", response.status);
            return res.status(502).json({ message: "Book details are temporarily unavailable." });
        }

        res.set("Cache-Control", "private, max-age=86400");
        res.json(await response.json());
    } catch (error) {
        console.error("Open Library work lookup error:", error);
        res.status(502).json({ message: "Book details are temporarily unavailable." });
    }
});

const getBorrower = async (user) => {
    const table = user.role === "student" ? "student" : "faculty";
    const idColumn = user.role === "student" ? "student_id" : "faculty_id";
    const result = await pool.query(
        `SELECT university_id FROM ${table} WHERE ${idColumn} = $1`,
        [user.userId]
    );

    if (result.rows.length === 0) {
        const error = new Error("Your borrower account could not be found.");
        error.status = 404;
        throw error;
    }

    return result.rows[0].university_id;
};

const parsePositiveInteger = (value, label) => {
    const number = Number(value);
    if (!Number.isInteger(number) || number <= 0) {
        const error = new Error(`Please provide a valid ${label}.`);
        error.status = 400;
        throw error;
    }
    return number;
};

const addFilter = (conditions, values, expression, value) => {
    values.push(value);
    conditions.push(expression.replace("?", `$${values.length}`));
};

router.get("/catalogue/filter-options", async (req, res) => {
    try {
        const [authors, publishers, countries, years] = await Promise.all([
            pool.query("SELECT DISTINCT author_name FROM author ORDER BY author_name LIMIT 500"),
            pool.query("SELECT DISTINCT publisher FROM book WHERE publisher IS NOT NULL ORDER BY publisher LIMIT 250"),
            pool.query("SELECT DISTINCT nationality FROM author WHERE nationality IS NOT NULL ORDER BY nationality LIMIT 250"),
            pool.query("SELECT MIN(publication_year) AS min_year, MAX(publication_year) AS max_year FROM book")
        ]);

        res.json({
            authors: authors.rows.map((row) => row.author_name),
            publishers: publishers.rows.map((row) => row.publisher),
            countries: countries.rows.map((row) => row.nationality),
            years: years.rows[0]
        });
    } catch (error) {
        console.error("Get catalogue filter options error:", error);
        res.status(500).json({ message: "Failed to fetch catalogue filters." });
    }
});

router.get("/catalogue", async (req, res) => {
    try {
        const conditions = [];
        const values = [];
        const search = String(req.query.search || "").trim();
        const author = String(req.query.author || "").trim();
        const publisher = String(req.query.publisher || "").trim();
        const country = String(req.query.country || "").trim();

        if (search.length > 100) {
            return res.status(400).json({ message: "Search text must be 100 characters or fewer." });
        }

        if (search) {
            values.push(`%${search}%`);
            conditions.push(`(
                b.title ILIKE $${values.length}
                OR b.isbn13 ILIKE $${values.length}
                OR b.publisher ILIKE $${values.length}
                OR EXISTS (
                    SELECT 1 FROM book_author search_ba
                    JOIN author search_a ON search_a.author_id = search_ba.author_id
                    WHERE search_ba.book_id = b.book_id
                      AND search_a.author_name ILIKE $${values.length}
                )
            )`);
        }
        if (author) {
            addFilter(conditions, values, `EXISTS (
                SELECT 1 FROM book_author filter_ba
                JOIN author filter_a ON filter_a.author_id = filter_ba.author_id
                WHERE filter_ba.book_id = b.book_id AND filter_a.author_name = ?
            )`, author);
        }
        if (publisher) {
            addFilter(conditions, values, "b.publisher = ?", publisher);
        }
        if (country) {
            addFilter(conditions, values, `EXISTS (
                SELECT 1 FROM book_author country_ba
                JOIN author country_a ON country_a.author_id = country_ba.author_id
                WHERE country_ba.book_id = b.book_id AND country_a.nationality = ?
            )`, country);
        }

        for (const [parameter, operator] of [["yearFrom", ">="], ["yearTo", "<="]]) {
            if (req.query[parameter] !== undefined && req.query[parameter] !== "") {
                const year = Number(req.query[parameter]);
                if (!Number.isInteger(year) || year < 1000 || year > 2100) {
                    return res.status(400).json({ message: `Enter a valid ${parameter === "yearFrom" ? "start" : "end"} year.` });
                }
                addFilter(conditions, values, `b.publication_year ${operator} ?`, year);
            }
        }

        if (req.query.available !== undefined && req.query.available !== "") {
            if (!["true", "false"].includes(String(req.query.available))) {
                return res.status(400).json({ message: "Availability filter must be true or false." });
            }
            conditions.push(req.query.available === "true"
                ? "b.available_quantity > 0"
                : "b.available_quantity = 0");
        }

        let isbns;
        if (req.query.isbns !== undefined) {
            isbns = String(req.query.isbns)
                .split(",")
                .map((isbn) => isbn.trim())
                .filter(Boolean);
            if (isbns.length > 500 || isbns.some((isbn) => !/^\d{13}$/.test(isbn))) {
                return res.status(400).json({ message: "The external subject filter returned an invalid ISBN list." });
            }
            if (isbns.length === 0) {
                return res.json({ books: [], page: 1, pageSize: 24, total: 0 });
            }
            values.push(isbns);
            conditions.push(`b.isbn13 = ANY($${values.length}::varchar[])`);
        }

        const whereClause = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";
        const countResult = await pool.query(
            `SELECT COUNT(*)::integer AS total FROM book b ${whereClause}`,
            values
        );

        const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
        const pageSize = Math.min(500, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 24));
        const offset = (page - 1) * pageSize;
        const listValues = [...values, pageSize, offset];
        const result = await pool.query(`
            SELECT
                b.book_id,
                b.isbn13,
                b.title,
                b.book_summary AS summary,
                b.subtitle,
                b.publisher,
                b.publication_year,
                b.available_quantity,
                b.quantity,
                COALESCE(
                    ARRAY_AGG(a.author_name ORDER BY ba.author_order)
                        FILTER (WHERE a.author_id IS NOT NULL),
                    ARRAY[]::varchar[]
                ) AS authors,
                COALESCE(
                    ARRAY_AGG(DISTINCT a.nationality ORDER BY a.nationality)
                        FILTER (WHERE a.nationality IS NOT NULL),
                    ARRAY[]::varchar[]
                ) AS author_countries
            FROM book b
            LEFT JOIN book_author ba ON ba.book_id = b.book_id
            LEFT JOIN author a ON a.author_id = ba.author_id
            ${whereClause}
            GROUP BY b.book_id
            ORDER BY b.title
            LIMIT $${listValues.length - 1}
            OFFSET $${listValues.length}
        `, listValues);

        res.json({
            books: result.rows,
            page,
            pageSize,
            total: countResult.rows[0].total
        });
    } catch (error) {
        console.error("Get borrower catalogue error:", error);
        res.status(error.status || 500).json({
            message: error.message || "Failed to fetch the catalogue."
        });
    }
});

router.get("/catalogue/:bookId", async (req, res) => {
    try {
        const bookId = parsePositiveInteger(req.params.bookId, "book ID");
        const result = await pool.query(`
            SELECT
                b.book_id,
                b.isbn13,
                b.title,
                b.book_summary AS summary,
                b.subtitle,
                b.publisher,
                b.publication_year,
                b.ddc_number,
                b.author_mark,
                b.available_quantity,
                b.quantity,
                COALESCE(
                    ARRAY_AGG(a.author_name ORDER BY ba.author_order)
                        FILTER (WHERE a.author_id IS NOT NULL),
                    ARRAY[]::varchar[]
                ) AS authors,
                COALESCE(
                    ARRAY_AGG(DISTINCT a.nationality ORDER BY a.nationality)
                        FILTER (WHERE a.nationality IS NOT NULL),
                    ARRAY[]::varchar[]
                ) AS author_countries
            FROM book b
            LEFT JOIN book_author ba ON ba.book_id = b.book_id
            LEFT JOIN author a ON a.author_id = ba.author_id
            WHERE b.book_id = $1
            GROUP BY b.book_id
        `, [bookId]);

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Book not found." });
        }
        res.json(result.rows[0]);
    } catch (error) {
        console.error("Get book details error:", error);
        res.status(error.status || 500).json({ message: error.message || "Failed to fetch book details." });
    }
});

router.use(roleMiddleware("student", "faculty"));

router.get("/me/loans", async (req, res) => {
    try {
        const universityId = await getBorrower(req.user);
        const result = await pool.query(
            "SELECT * FROM v_my_loans WHERE university_id = $1 ORDER BY issued_at DESC",
            [universityId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Get borrower loans error:", error);
        res.status(error.status || 500).json({ message: error.message || "Failed to fetch your loans." });
    }
});

router.get("/me/reservations", async (req, res) => {
    try {
        const universityId = await getBorrower(req.user);
        const result = await pool.query(
            "SELECT * FROM v_my_reservations WHERE university_id = $1 ORDER BY reserved_at DESC",
            [universityId]
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Get borrower reservations error:", error);
        res.status(error.status || 500).json({ message: error.message || "Failed to fetch your reservations." });
    }
});

router.post("/me/reservations", async (req, res) => {
    try {
        const universityId = await getBorrower(req.user);
        const bookId = parsePositiveInteger(req.body?.book_id, "book ID");
        const result = await pool.query(
            "CALL sp_reserve_title($1, $2, NULL)",
            [universityId, bookId]
        );
        res.status(201).json({
            message: "Reservation placed successfully.",
            reservation_id: result.rows[0]?.p_reservation_id
        });
    } catch (error) {
        console.error("Place borrower reservation error:", error);
        res.status(error.status || 400).json({ message: error.message || "Failed to place reservation." });
    }
});

router.delete("/me/reservations/:reservationId", async (req, res) => {
    try {
        const universityId = await getBorrower(req.user);
        const reservationId = parsePositiveInteger(req.params.reservationId, "reservation ID");
        await pool.query("CALL sp_cancel_reservation($1, $2)", [reservationId, universityId]);
        res.json({ message: "Reservation cancelled successfully." });
    } catch (error) {
        console.error("Cancel borrower reservation error:", error);
        res.status(error.status || 400).json({ message: error.message || "Failed to cancel reservation." });
    }
});

router.get("/me/favourites", async (req, res) => {
    try {
        const table = req.user.role === "student" ? "student_favourite" : "faculty_favourite";
        const borrowerColumn = req.user.role === "student" ? "student_id" : "faculty_id";
        const result = await pool.query(`
            SELECT
                b.book_id,
                b.isbn13,
                b.title,
                b.book_summary AS summary,
                b.publisher,
                b.publication_year,
                b.available_quantity,
                favourite.added_at,
                COALESCE(
                    ARRAY_AGG(a.author_name ORDER BY ba.author_order)
                        FILTER (WHERE a.author_id IS NOT NULL),
                    ARRAY[]::varchar[]
                ) AS authors
            FROM ${table} favourite
            JOIN book b ON b.book_id = favourite.book_id
            LEFT JOIN book_author ba ON ba.book_id = b.book_id
            LEFT JOIN author a ON a.author_id = ba.author_id
            WHERE favourite.${borrowerColumn} = $1
            GROUP BY b.book_id, favourite.added_at
            ORDER BY favourite.added_at DESC
        `, [req.user.userId]);
        res.json(result.rows);
    } catch (error) {
        console.error("Get borrower favourites error:", error);
        res.status(500).json({ message: "Failed to fetch your saved books." });
    }
});

router.post("/me/favourites/:bookId", async (req, res) => {
    try {
        const universityId = await getBorrower(req.user);
        const bookId = parsePositiveInteger(req.params.bookId, "book ID");
        await pool.query("CALL sp_add_favourite($1, $2)", [universityId, bookId]);
        res.json({ message: "Book saved to your favourites." });
    } catch (error) {
        console.error("Add borrower favourite error:", error);
        res.status(error.status || 400).json({ message: error.message || "Failed to save this book." });
    }
});

router.delete("/me/favourites/:bookId", async (req, res) => {
    try {
        const universityId = await getBorrower(req.user);
        const bookId = parsePositiveInteger(req.params.bookId, "book ID");
        await pool.query("CALL sp_remove_favourite($1, $2)", [universityId, bookId]);
        res.json({ message: "Book removed from your favourites." });
    } catch (error) {
        console.error("Remove borrower favourite error:", error);
        res.status(error.status || 400).json({ message: error.message || "Failed to remove this book." });
    }
});

module.exports = router;
