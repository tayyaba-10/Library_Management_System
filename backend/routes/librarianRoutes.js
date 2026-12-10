
const express = require("express");
const router = express.Router();

const pool = require("../config/db");
const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const { createEmailTransport } = require("../services/emailService");

// All routes require librarian login
router.use(authMiddleware, roleMiddleware("librarian"));


// 1. GET ALL BOOKS
router.get("/books", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                b.book_id,
                b.isbn13,
                b.barcode,
                b.title,
                b.book_summary,
                b.subtitle,
                b.ddc_number,
                b.author_mark,
                b.publication_year,
                b.publisher,
                b.price,
                b.quantity,
                b.available_quantity,
                b.damaged_quantity,
                b.date_added,
                COALESCE(
                    ARRAY_AGG(a.author_name ORDER BY ba.author_order)
                    FILTER (WHERE a.author_id IS NOT NULL),
                    ARRAY[]::varchar[]
                ) AS authors
            FROM book b
            LEFT JOIN book_author ba ON b.book_id = ba.book_id
            LEFT JOIN author a ON ba.author_id = a.author_id
            GROUP BY b.book_id
            ORDER BY b.book_id;
        `);

        res.json(result.rows);
    } catch (error) {
        console.error("Get books error:", error);
        res.status(500).json({ message: "Failed to fetch books" });
    }
});


// 2. ADD A BOOK
router.post("/books", async (req, res) => {
    try {
        const {
            isbn13,
            barcode,
            title,
            subtitle,
            ddc_number,
            author_mark,
            publication_year,
            publisher,
            price,
            quantity,
            authors
        } = req.body;

        if (
            !isbn13 ||
            !barcode ||
            !title ||
            !ddc_number ||
            !author_mark ||
            price === undefined ||
            quantity === undefined ||
            !Array.isArray(authors) ||
            authors.length === 0
        ) {
            return res.status(400).json({
                message: "Please provide all required book details and at least one author"
            });
        }

        const authorNames = authors
            .map(name => String(name).trim())
            .filter(name => name.length > 0);

        if (authorNames.length === 0) {
            return res.status(400).json({
                message: "At least one valid author is required"
            });
        }

        const result = await pool.query(
            `CALL sp_add_book($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
                req.user.userId,
                isbn13,
                barcode,
                title,
                ddc_number,
                author_mark,
                publication_year || null,
                price,
                quantity,
                authorNames,
                subtitle || null,
                publisher || null,
                null
            ]
        );

        res.status(201).json({
            message: "Book added successfully",
            bookId: result.rows[0]?.p_book_id
        });

    } catch (error) {
        console.error("Add book error:", error);
        res.status(500).json({
            message: error.message || "Failed to add book"
        });
    }
});


// 3. UPDATE BOOK DETAILS
router.put("/books/:id", async (req, res) => {
    try {
        const bookId = Number(req.params.id);
        const { subtitle, ddc_number, author_mark, publication_year, publisher, price } = req.body;
        const protectedFields = ["title", "isbn13", "barcode"];

        if (!Number.isInteger(bookId) || bookId <= 0) {
            return res.status(400).json({
                message: "Please provide a valid book ID."
            });
        }

        if (protectedFields.some((field) => Object.prototype.hasOwnProperty.call(req.body || {}, field))) {
            return res.status(400).json({
                message: "Book title, ISBN, and barcode are fixed catalogue identifiers and cannot be changed."
            });
        }

        if (
            typeof ddc_number !== "string" || !ddc_number.trim() || ddc_number.trim().length > 20
            || typeof author_mark !== "string" || !author_mark.trim() || author_mark.trim().length > 50
            || !Number.isFinite(Number(price)) || Number(price) < 0
        ) {
            return res.status(400).json({
                message: "Provide a valid classification number, author mark, and non-negative price."
            });
        }

        const year = publication_year === "" || publication_year === null ? null : Number(publication_year);
        if (year !== null && (!Number.isInteger(year) || year < 1000 || year > 2100)) {
            return res.status(400).json({ message: "Publication year must be between 1000 and 2100." });
        }
        if (subtitle !== undefined && subtitle !== null && (typeof subtitle !== "string" || subtitle.length > 200)) {
            return res.status(400).json({ message: "Subtitle must be 200 characters or fewer." });
        }
        if (publisher !== undefined && publisher !== null && (typeof publisher !== "string" || publisher.length > 100)) {
            return res.status(400).json({ message: "Publisher must be 100 characters or fewer." });
        }

        const result = await pool.query(`
            UPDATE book
            SET subtitle = $1,
                ddc_number = $2,
                author_mark = $3,
                publication_year = $4,
                publisher = $5,
                price = $6
            WHERE book_id = $7
            RETURNING book_id
        `, [
            subtitle?.trim() || null,
            ddc_number.trim(),
            author_mark.trim(),
            year,
            publisher?.trim() || null,
            Number(price),
            bookId
        ]);
        if (result.rowCount === 0) {
            return res.status(404).json({ message: "Book not found." });
        }

        res.json({
            message: "Book details updated. Title, ISBN, and barcode remain unchanged."
        });

    } catch (error) {
        console.error("Update book error:", error);
        res.status(500).json({
            message: error.message || "Failed to update book"
        });
    }
});

router.get("/barcode/:barcode/active-loans", async (req, res) => {
    const barcode = String(req.params.barcode || "").trim();
    if (!/^\d{13}$/.test(barcode)) {
        return res.status(400).json({ message: "Scan or enter a 13-digit book barcode." });
    }

    try {
        const result = await pool.query(`
            SELECT
                l.loan_id,
                l.due_date,
                b.title AS book_title,
                b.barcode,
                CASE WHEN l.student_id IS NOT NULL THEN 'Student' ELSE 'Faculty' END AS borrower_type,
                COALESCE(s.full_name, f.full_name) AS borrower_name,
                COALESCE(s.university_id, f.university_id) AS university_id
            FROM book b
            JOIN loan l ON l.book_id = b.book_id AND l.returned_at IS NULL
            LEFT JOIN student s ON s.student_id = l.student_id
            LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
            WHERE b.barcode = $1
            ORDER BY l.due_date, l.loan_id
        `, [barcode]);
        res.json({ barcode, loans: result.rows });
    } catch (error) {
        console.error("Find active loans by barcode error:", error);
        res.status(500).json({ message: "Could not look up active loans for this barcode." });
    }
});


// 4. ADD MORE COPIES
router.post("/books/:id/copies", async (req, res) => {
    try {
        const bookId = parseInt(req.params.id);
        const { copies } = req.body;

        if (
            !Number.isInteger(bookId) ||
            !Number.isInteger(copies) ||
            copies <= 0
        ) {
            return res.status(400).json({
                message: "Enter a valid book ID and a positive number of copies"
            });
        }

        await pool.query(
            `CALL sp_add_copies($1, $2)`,
            [bookId, copies]
        );

        res.json({
            message: "Copies added successfully"
        });

    } catch (error) {
        console.error("Add copies error:", error);
        res.status(500).json({
            message: error.message || "Failed to add copies"
        });
    }
});
// 5. ISSUE A BOOK
router.post("/issue-book", async (req, res) => {
    try {
        const { university_id, barcode } = req.body;

        if (!university_id || !barcode) {
            return res.status(400).json({
                message: "University ID and book barcode are required."
            });
        }

        const result = await pool.query(
            `CALL sp_issue_book($1, $2, NULL)`,
            [university_id.trim(), barcode.trim()]
        );

        const loanId = result.rows[0]?.p_loan_id;

        res.status(201).json({
            message: "Book issued successfully!",
            loan_id: loanId
        });

    } catch (error) {
        console.error("Issue book error:", error);

        res.status(400).json({
            message: error.message || "Failed to issue book"
        });
    }
});

// 6. RETURN A BOOK
router.post("/return-book", async (req, res) => {
    try {
        const { loan_id, damaged } = req.body;

        const loanId = Number(loan_id);

        if (!Number.isInteger(loanId) || loanId <= 0) {
            return res.status(400).json({
                message: "Please enter a valid loan ID."
            });
        }

        if (typeof damaged !== "boolean") {
            return res.status(400).json({
                message: "Please specify whether the book is damaged."
            });
        }

        const result = await pool.query(
            `CALL sp_return_book($1, $2, NULL)`,
            [loanId, damaged]
        );

        const lateFee = result.rows[0]?.p_late_fee ?? 0;

        res.json({
            message: "Book returned successfully!",
            loan_id: loanId,
            late_fee: lateFee
        });

    } catch (error) {
        console.error("Return book error:", error);

        res.status(400).json({
            message: error.message || "Failed to return book."
        });
    }
});


// 7. REISSUE A BOOK
router.post("/reissue-book", async (req, res) => {
    try {
        const { loan_id } = req.body;
        const loanId = Number(loan_id);

        if (!Number.isInteger(loanId) || loanId <= 0) {
            return res.status(400).json({
                message: "Please enter a valid loan ID."
            });
        }

        const result = await pool.query(
            `CALL sp_reissue_loan($1, NULL)`,
            [loanId]
        );

        const newLoanId = result.rows[0]?.p_new_loan_id;

        res.json({
            message: "Book reissued successfully!",
            new_loan_id: newLoanId
        });

    } catch (error) {
        console.error("Reissue book error:", error);

        res.status(400).json({
            message: error.message || "Failed to reissue book."
        });
    }
});

// GET all loans for the librarian
router.get("/loans", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                l.loan_id,
                l.issued_at,
                l.due_date,
                l.returned_at,
                l.issue_type,
                l.damage_status,
                l.book_id,
                b.title AS book_title,
                b.barcode,

                CASE
                    WHEN l.student_id IS NOT NULL THEN 'Student'
                    WHEN l.faculty_id IS NOT NULL THEN 'Faculty'
                END AS borrower_type,

                COALESCE(s.full_name, f.full_name) AS borrower_name,

                COALESCE(
                    s.university_id::text,
                    f.university_id::text
                ) AS university_id,

                CASE
                    WHEN l.returned_at IS NOT NULL THEN 'Returned'
                    WHEN l.due_date < CURRENT_DATE THEN 'Overdue'
                    ELSE 'Active'
                END AS loan_status

            FROM loan l
            JOIN book b ON l.book_id = b.book_id
            LEFT JOIN student s ON l.student_id = s.student_id
            LEFT JOIN faculty f ON l.faculty_id = f.faculty_id

            ORDER BY
                CASE
                    WHEN l.returned_at IS NULL THEN 0
                    ELSE 1
                END,
                l.due_date ASC
        `);

        res.json(result.rows);

    } catch (error) {
        console.error("Error fetching loans:", error);
        res.status(500).json({
            message: "Failed to fetch loans"
        });
    }
});

const damageCaseQuery = `
    SELECT
        damage.loan_id,
        damage.damage_status,
        damage.returned_at,
        l.due_date,
        l.damage_confirmed_at,
        l.damage_posted_at,
        b.book_id,
        damage.title AS book_title,
        fn_damage_charge(l.loan_id) AS damage_charge,
        CASE
            WHEN l.student_id IS NOT NULL THEN 'Student'
            ELSE 'Faculty'
        END AS borrower_type,
        damage.borrower_name,
        COALESCE(s.university_id, f.university_id) AS university_id
    FROM v_pending_damage_loans damage
    JOIN loan l ON l.loan_id = damage.loan_id
    JOIN book b ON b.book_id = l.book_id
    LEFT JOIN student s ON s.student_id = l.student_id
    LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
`;

const isValidLoanId = (loanId) => Number.isInteger(Number(loanId)) && Number(loanId) > 0;

const runDamageProcedure = async (res, procedure, loanId, extraArgument) => {
    if (!isValidLoanId(loanId)) {
        return res.status(400).json({ message: "Please enter a valid loan ID." });
    }

    try {
        if (extraArgument === undefined) {
            await pool.query(`CALL ${procedure}($1)`, [Number(loanId)]);
        } else {
            await pool.query(`CALL ${procedure}($1, $2)`, [Number(loanId), extraArgument]);
        }

        return res.json({ message: "Damage case updated successfully.", loan_id: Number(loanId) });
    } catch (error) {
        console.error(`${procedure} error:`, error);
        return res.status(400).json({ message: error.message || "Failed to update damage case." });
    }
};

router.get("/pending-damage", async (req, res) => {
    try {
        const result = await pool.query(
            `${damageCaseQuery} WHERE damage.damage_status = 'PENDING' ORDER BY damage.returned_at`
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Get pending damage cases error:", error);
        res.status(500).json({ message: "Failed to fetch pending damage cases." });
    }
});

router.get("/disputed-damage", async (req, res) => {
    try {
        const result = await pool.query(
            `${damageCaseQuery} WHERE damage.damage_status = 'DISPUTED' ORDER BY damage.returned_at`
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Get disputed damage cases error:", error);
        res.status(500).json({ message: "Failed to fetch disputed damage cases." });
    }
});

router.get("/confirmed-damage", async (req, res) => {
    try {
        const result = await pool.query(
            `SELECT
                l.loan_id,
                l.damage_status,
                l.returned_at,
                l.due_date,
                l.damage_confirmed_at,
                l.damage_posted_at,
                b.book_id,
                b.title AS book_title,
                fn_damage_charge(l.loan_id) AS damage_charge,
                CASE
                    WHEN l.student_id IS NOT NULL THEN 'Student'
                    ELSE 'Faculty'
                END AS borrower_type,
                COALESCE(s.full_name, f.full_name) AS borrower_name,
                COALESCE(s.university_id, f.university_id) AS university_id
            FROM loan l
            JOIN book b ON b.book_id = l.book_id
            LEFT JOIN student s ON s.student_id = l.student_id
            LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
            WHERE l.damage_status IN ('CONFIRMED', 'POSTED')
            ORDER BY l.returned_at`
        );
        res.json(result.rows);
    } catch (error) {
        console.error("Get confirmed damage cases error:", error);
        res.status(500).json({ message: "Failed to fetch confirmed damage cases." });
    }
});

router.post("/confirm-damage", async (req, res) => {
    return runDamageProcedure(res, "sp_confirm_damage", req.body.loan_id);
});

router.post("/dispute-damage", async (req, res) => {
    return runDamageProcedure(res, "sp_dispute_damage", req.body.loan_id);
});

router.post("/resolve-dispute", async (req, res) => {
    const { loan_id: loanId, uphold } = req.body;
    if (typeof uphold !== "boolean") {
        return res.status(400).json({ message: "Choose whether to uphold the damage claim." });
    }
    return runDamageProcedure(res, "sp_resolve_dispute", loanId, uphold);
});

router.post("/post-damage-charge", async (req, res) => {
    return runDamageProcedure(res, "sp_post_damage_charge", req.body.loan_id);
});

router.get("/fines", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                fee.loan_id,
                fee.due_date,
                fee.returned_at,
                fee.days_late,
                fee.late_fee,
                b.title AS book_title,
                CASE
                    WHEN l.student_id IS NOT NULL THEN 'Student'
                    ELSE 'Faculty'
                END AS borrower_type,
                COALESCE(s.full_name, f.full_name) AS borrower_name,
                COALESCE(s.university_id, f.university_id) AS university_id,
                CASE
                    WHEN l.returned_at IS NOT NULL THEN 'Returned'
                    WHEN l.due_date < CURRENT_DATE THEN 'Overdue'
                    ELSE 'Active'
                END AS loan_status
            FROM v_loan_late_fee fee
            JOIN loan l ON l.loan_id = fee.loan_id
            JOIN book b ON b.book_id = l.book_id
            LEFT JOIN student s ON s.student_id = l.student_id
            LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
            WHERE fee.late_fee > 0
            ORDER BY fee.due_date
        `);
        res.json(result.rows);
    } catch (error) {
        console.error("Get late fees error:", error);
        res.status(500).json({ message: "Failed to fetch late fees." });
    }
});

router.get("/reservations", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT
                r.reservation_id,
                r.book_id,
                b.title AS book_title,
                r.reservation_status,
                r.reserved_at,
                r.expires_at,
                r.notified_at,
                CASE
                    WHEN r.reservation_status = 'ACTIVE' AND r.expires_at <= now()
                        THEN 'EXPIRY DUE'
                    ELSE r.reservation_status
                END AS display_status,
                CASE
                    WHEN r.notified_at IS NOT NULL THEN 'Notification recorded'
                    ELSE 'Waiting'
                END AS notification_status,
                fn_queue_position(r.reservation_id) AS queue_position,
                CASE
                    WHEN r.student_id IS NOT NULL THEN 'Student'
                    ELSE 'Faculty'
                END AS borrower_type,
                COALESCE(s.full_name, f.full_name) AS borrower_name,
                COALESCE(s.university_id, f.university_id) AS university_id,
                b.available_quantity,
                (
                    SELECT COUNT(*)
                    FROM reservation active_reservation
                    WHERE active_reservation.book_id = r.book_id
                      AND active_reservation.reservation_status = 'ACTIVE'
                ) AS active_reservations
            FROM reservation r
            JOIN book b ON b.book_id = r.book_id
            LEFT JOIN student s ON s.student_id = r.student_id
            LEFT JOIN faculty f ON f.faculty_id = r.faculty_id
            ORDER BY
                CASE WHEN r.reservation_status = 'ACTIVE' THEN 0 ELSE 1 END,
                r.reserved_at,
                r.reservation_id
        `);
        res.json(result.rows);
    } catch (error) {
        console.error("Get reservations error:", error);
        res.status(500).json({ message: "Failed to fetch reservations." });
    }
});

router.post("/reservations/:reservationId/cancel", async (req, res) => {
    const reservationId = Number(req.params.reservationId);
    if (!Number.isInteger(reservationId) || reservationId <= 0) {
        return res.status(400).json({ message: "Please enter a valid reservation ID." });
    }

    try {
        await pool.query("CALL sp_cancel_reservation($1, NULL)", [reservationId]);
        res.json({ message: "Reservation cancelled successfully.", reservation_id: reservationId });
    } catch (error) {
        console.error("Cancel reservation error:", error);
        res.status(400).json({ message: error.message || "Failed to cancel reservation." });
    }
});

router.post("/reservations/run-maintenance", async (req, res) => {
    try {
        await pool.query("CALL sp_run_maintenance()");
        res.json({ message: "Reservation expiry maintenance completed." });
    } catch (error) {
        console.error("Reservation maintenance error:", error);
        res.status(500).json({ message: error.message || "Failed to run reservation maintenance." });
    }
});

router.get("/email-candidates", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT *
            FROM (
                SELECT
                    'OVERDUE_REMINDER'::text AS notification_type,
                    l.loan_id AS reference_id,
                    b.title AS book_title,
                    l.due_date,
                    l.damage_status,
                    NULL::timestamptz AS collect_before,
                    COALESCE(s.full_name, f.full_name) AS borrower_name,
                    COALESCE(s.email, f.email) AS borrower_email,
                    COALESCE(s.university_id::text, f.university_id::text) AS university_id,
                    (SELECT MAX(log.sent_at) FROM library_email_log log
                     WHERE log.notification_type = 'OVERDUE_REMINDER' AND log.loan_id = l.loan_id) AS last_sent_at,
                    EXISTS (
                        SELECT 1 FROM library_email_log log
                        WHERE log.notification_type = 'OVERDUE_REMINDER'
                          AND log.loan_id = l.loan_id
                          AND log.sent_at > now() - INTERVAL '24 hours'
                    ) AS sent_recently
                FROM loan l
                JOIN book b ON b.book_id = l.book_id
                LEFT JOIN student s ON s.student_id = l.student_id
                LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
                WHERE l.returned_at IS NULL AND l.due_date < CURRENT_DATE

                UNION ALL

                SELECT
                    'DAMAGE_NOTICE'::text,
                    l.loan_id,
                    b.title,
                    l.due_date,
                    l.damage_status,
                    NULL::timestamptz,
                    COALESCE(s.full_name, f.full_name),
                    COALESCE(s.email, f.email),
                    COALESCE(s.university_id::text, f.university_id::text),
                    (SELECT MAX(log.sent_at) FROM library_email_log log
                     WHERE log.notification_type = 'DAMAGE_NOTICE' AND log.loan_id = l.loan_id),
                    EXISTS (
                        SELECT 1 FROM library_email_log log
                        WHERE log.notification_type = 'DAMAGE_NOTICE'
                          AND log.loan_id = l.loan_id
                          AND log.sent_at > now() - INTERVAL '24 hours'
                    )
                FROM loan l
                JOIN book b ON b.book_id = l.book_id
                LEFT JOIN student s ON s.student_id = l.student_id
                LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
                WHERE l.damage_status IN ('PENDING', 'DISPUTED', 'CONFIRMED', 'POSTED')

                UNION ALL

                SELECT
                    'RESERVATION_AVAILABLE'::text,
                    r.reservation_id,
                    b.title,
                    NULL::date,
                    NULL::varchar,
                    r.expires_at,
                    COALESCE(s.full_name, f.full_name),
                    COALESCE(s.email, f.email),
                    COALESCE(s.university_id::text, f.university_id::text),
                    (SELECT MAX(log.sent_at) FROM library_email_log log
                     WHERE log.notification_type = 'RESERVATION_AVAILABLE' AND log.reservation_id = r.reservation_id),
                    EXISTS (
                        SELECT 1 FROM library_email_log log
                        WHERE log.notification_type = 'RESERVATION_AVAILABLE'
                          AND log.reservation_id = r.reservation_id
                          AND log.sent_at > now() - INTERVAL '24 hours'
                    )
                FROM reservation r
                JOIN book b ON b.book_id = r.book_id
                LEFT JOIN student s ON s.student_id = r.student_id
                LEFT JOIN faculty f ON f.faculty_id = r.faculty_id
                WHERE r.reservation_status = 'ACTIVE'
                  AND r.notified_at IS NOT NULL
                  AND r.expires_at > now()
                  AND b.available_quantity > 0
            ) candidates
            ORDER BY CASE notification_type
                WHEN 'OVERDUE_REMINDER' THEN 1
                WHEN 'DAMAGE_NOTICE' THEN 2
                ELSE 3
            END, due_date NULLS LAST, collect_before
        `);
        res.json(result.rows);
    } catch (error) {
        console.error("Get email notification candidates error:", error);
        res.status(500).json({ message: "Failed to fetch email notification candidates." });
    }
});

router.post("/send-email", async (req, res) => {
    const { notification_type: type, reference_id: referenceId } = req.body || {};
    const id = Number(referenceId);
    const validTypes = ["OVERDUE_REMINDER", "DAMAGE_NOTICE", "RESERVATION_AVAILABLE"];
    if (!validTypes.includes(type) || !Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ message: "Choose a valid notification and record." });
    }

    let email;
    try {
        email = createEmailTransport();
    } catch (error) {
        return res.status(error.status || 503).json({ message: error.message });
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        let candidate;
        if (type === "RESERVATION_AVAILABLE") {
            const result = await client.query(`
                SELECT r.reservation_id, r.expires_at, b.title AS book_title,
                       COALESCE(s.full_name, f.full_name) AS borrower_name,
                       COALESCE(s.email, f.email) AS borrower_email
                FROM reservation r
                JOIN book b ON b.book_id = r.book_id
                LEFT JOIN student s ON s.student_id = r.student_id
                LEFT JOIN faculty f ON f.faculty_id = r.faculty_id
                WHERE r.reservation_id = $1
                  AND r.reservation_status = 'ACTIVE'
                  AND r.notified_at IS NOT NULL
                  AND r.expires_at > now()
                  AND b.available_quantity > 0
                FOR UPDATE OF r
            `, [id]);
            candidate = result.rows[0];
        } else {
            const condition = type === "OVERDUE_REMINDER"
                ? "l.returned_at IS NULL AND l.due_date < CURRENT_DATE"
                : "l.damage_status IN ('PENDING', 'DISPUTED', 'CONFIRMED', 'POSTED')";
            const result = await client.query(`
                SELECT l.loan_id, l.due_date, l.damage_status, b.title AS book_title,
                       COALESCE(s.full_name, f.full_name) AS borrower_name,
                       COALESCE(s.email, f.email) AS borrower_email
                FROM loan l
                JOIN book b ON b.book_id = l.book_id
                LEFT JOIN student s ON s.student_id = l.student_id
                LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
                WHERE l.loan_id = $1 AND ${condition}
                FOR UPDATE OF l
            `, [id]);
            candidate = result.rows[0];
        }

        if (!candidate) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "This notification is no longer applicable." });
        }
        if (!candidate.borrower_email) {
            await client.query("ROLLBACK");
            return res.status(409).json({ message: "The borrower account has no email address." });
        }

        const referenceColumn = type === "RESERVATION_AVAILABLE" ? "reservation_id" : "loan_id";
        const recent = await client.query(`
            SELECT sent_at
            FROM library_email_log
            WHERE notification_type = $1 AND ${referenceColumn} = $2
              AND sent_at > now() - INTERVAL '24 hours'
            ORDER BY sent_at DESC
            LIMIT 1
        `, [type, id]);
        if (recent.rowCount) {
            await client.query("ROLLBACK");
            return res.status(429).json({
                message: "A reminder for this record was already sent in the last 24 hours."
            });
        }

        const message = type === "OVERDUE_REMINDER"
            ? `Our records show that "${candidate.book_title}" was due on ${new Date(candidate.due_date).toLocaleDateString()}. Please return it to the library or contact the librarian if you have already returned it.`
            : type === "DAMAGE_NOTICE"
                ? `The library has recorded a damage status of ${candidate.damage_status} for "${candidate.book_title}". Please contact the library team if you have questions about this record.`
                : `Your reserved book "${candidate.book_title}" is ready for collection. Please collect it by ${new Date(candidate.expires_at).toLocaleString()} or the reservation may expire.`;
        const subject = type === "OVERDUE_REMINDER"
            ? `Overdue loan reminder: ${candidate.book_title}`
            : type === "DAMAGE_NOTICE"
                ? `Library damage notice: ${candidate.book_title}`
                : `Your reserved book is ready: ${candidate.book_title}`;

        const sent = await email.transporter.sendMail({
            from: email.from,
            to: candidate.borrower_email,
            subject,
            text: `Hello ${candidate.borrower_name},\n\n${message}\n\nUniversity Library`
        });
        await client.query(`
            INSERT INTO library_email_log
                (notification_type, loan_id, reservation_id, recipient_email, sent_by_librarian_id, provider_message_id)
            VALUES ($1, $2, $3, $4, $5, $6)
        `, [
            type,
            type === "RESERVATION_AVAILABLE" ? null : id,
            type === "RESERVATION_AVAILABLE" ? id : null,
            candidate.borrower_email,
            req.user.userId,
            sent.messageId || null
        ]);
        await client.query("COMMIT");
        res.json({ message: `Email sent to ${candidate.borrower_email}.` });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Send library email error:", error);
        res.status(error.status || 502).json({
            message: error.message || "Email could not be delivered. Check SMTP settings and try again."
        });
    } finally {
        client.release();
    }
});


module.exports = router;
