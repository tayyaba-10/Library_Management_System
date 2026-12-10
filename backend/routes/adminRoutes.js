const authMiddleware = require("../middleware/authMiddleware");
const roleMiddleware = require("../middleware/roleMiddleware");
const express = require("express");
const pool = require("../config/db");

const authenticateToken = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();

// Admin dashboard statistics
router.get(
    "/overview",
    authenticateToken,
    authorizeRoles("admin"),
    async (req, res) => {
        try {
            const result = await pool.query(`
                SELECT
                    (SELECT COUNT(*) FROM student) AS total_students,

                    (SELECT COUNT(*) FROM faculty) AS total_faculty,

                    (SELECT COUNT(*) FROM librarian) AS total_librarians,

                    (SELECT COUNT(*) FROM book) AS total_titles,

                    (SELECT COALESCE(SUM(quantity), 0) FROM book)
                        AS total_copies,

                    (SELECT COALESCE(SUM(available_quantity), 0) FROM book)
                        AS available_copies,

                    (SELECT COUNT(*) FROM loan
                     WHERE returned_at IS NULL)
                        AS active_loans,

                    (SELECT COUNT(*) FROM loan
                     WHERE returned_at IS NULL
                     AND due_date < CURRENT_DATE)
                        AS overdue_loans,

                    (SELECT COUNT(*) FROM reservation
                     WHERE reservation_status = 'ACTIVE')
                        AS active_reservations
            `);

            res.json({
                message: "Admin dashboard statistics retrieved successfully.",
                statistics: result.rows[0]
            });

        } catch (error) {
            console.error("Admin overview error:", error);

            res.status(500).json({
                message: "Unable to retrieve dashboard statistics."
            });
        }
    }
);
// Get all students
router.get(
    "/students",
    authenticateToken,
    authorizeRoles("admin"),
    async (req, res) => {
        try {
            const result = await pool.query(`
                SELECT
                    student_id,
                    university_id,
                    full_name,
                    email,
                    department,
                    date_added
                FROM student
                ORDER BY student_id
            `);

            res.json({
                message: "Students retrieved successfully.",
                students: result.rows
            });

        } catch (error) {
            console.error("Get students error:", error);

            res.status(500).json({
                message: "Unable to retrieve students."
            });
        }
    }
);

// ADD STUDENT
router.post("/students", authenticateToken, authorizeRoles("admin"), async (req, res) => {
    try {
        const {
            university_id,
            full_name,
            email,
            password,
            department
        } = req.body;

        if (!university_id || !full_name || !email || !password || !department) {
            return res.status(400).json({
                message: "All fields are required."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters."
            });
        }

        const result = await pool.query(
            `CALL sp_add_student($1, $2, $3, $4, $5, $6, $7)`,
            [
                req.user.userId,
                university_id,
                full_name,
                email,
                password,
                department,
                null
            ]
        );

        res.status(201).json({
            message: "Student added successfully!",
            student_id: result.rows[0].p_student_id
        });

    } catch (error) {
        console.error("Add student error:", error);

        res.status(500).json({
            message: error.message || "Failed to add student."
        });
    }
});

// UPDATE STUDENT
router.put("/students/:id", authenticateToken, authorizeRoles("admin"), async (req, res) => {
    try {
        const studentId = parseInt(req.params.id);

        const { full_name, email, department } = req.body;

        if (!Number.isInteger(studentId) || studentId <= 0) {
            return res.status(400).json({
                message: "Invalid student ID."
            });
        }

        if (!full_name || !email || !department) {
            return res.status(400).json({
                message: "All fields are required."
            });
        }

        await pool.query(
            "CALL sp_update_student($1, $2, $3, $4)",
            [studentId, full_name, email, department]
        );

        res.json({
            message: "Student updated successfully!"
        });

    } catch (error) {
        console.error("Update student error:", error);

        res.status(500).json({
            message: error.message || "Failed to update student."
        });
    }
});

// GET ALL FACULTY
router.get("/faculty", authenticateToken, authorizeRoles("admin"), async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT faculty_id, university_id, full_name, email,
                   department, date_added
            FROM faculty
            ORDER BY faculty_id
        `);

        res.json({ faculty: result.rows });
    } catch (error) {
        console.error("Get faculty error:", error);
        res.status(500).json({ message: "Failed to load faculty." });
    }
});

// ADD FACULTY
router.post("/faculty", authenticateToken, authorizeRoles("admin"), async (req, res) => {
    try {
        const {
            university_id,
            full_name,
            email,
            password,
            department
        } = req.body;

        if (!/^[0-9]+$/.test(String(university_id || ""))) {
            return res.status(400).json({
                message: "University ID must contain numbers only."
            });
        }

        if (!full_name || !email || !password || !department) {
            return res.status(400).json({
                message: "All fields are required."
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters."
            });
        }

        const result = await pool.query(
            "CALL sp_add_faculty($1, $2, $3, $4, $5, $6, $7)",
            [
                req.user.userId,
                university_id,
                full_name,
                email,
                password,
                department,
                null
            ]
        );

        res.status(201).json({
            message: "Faculty added successfully!",
            faculty_id: result.rows[0].p_faculty_id
        });
    } catch (error) {
        console.error("Add faculty error:", error);
        res.status(500).json({
            message: error.message || "Failed to add faculty."
        });
    }
});

// UPDATE FACULTY
router.put("/faculty/:id", authenticateToken, authorizeRoles("admin"), async (req, res) => {
    try {
        const facultyId = parseInt(req.params.id);
        const { full_name, email, department } = req.body;

        if (!Number.isInteger(facultyId) || facultyId <= 0) {
            return res.status(400).json({
                message: "Invalid faculty ID."
            });
        }

        if (!full_name || !email || !department) {
            return res.status(400).json({
                message: "All fields are required."
            });
        }

        await pool.query(
            "CALL sp_update_faculty($1, $2, $3, $4)",
            [facultyId, full_name, email, department]
        );

        res.json({ message: "Faculty updated successfully!" });
    } catch (error) {
        console.error("Update faculty error:", error);
        res.status(500).json({
            message: error.message || "Failed to update faculty."
        });
    }
});
// GET ALL LIBRARIANS
router.get(
    "/librarians",
    authMiddleware,
    roleMiddleware("admin"),
    async (req, res) => {
        try {
            const result = await pool.query(`
                SELECT
                    librarian_id,
                    staff_id,
                    full_name,
                    email
                FROM librarian
                ORDER BY librarian_id
            `);

            res.json(result.rows);
        } catch (error) {
            console.error("Error fetching librarians:", error);
            res.status(500).json({ message: "Failed to fetch librarians" });
        }
    }
);


// ADD LIBRARIAN
router.post(
    "/librarians",
    authMiddleware,
    roleMiddleware("admin"),
    async (req, res) => {
        try {
            const { staff_id, full_name, email, password } = req.body;

            if (!staff_id || !full_name || !email || !password) {
                return res.status(400).json({
                    message: "All fields are required"
                });
            }

            await pool.query(
                `CALL sp_add_librarian($1, $2, $3, $4)`,
                [staff_id, full_name, email, password]
            );

            res.status(201).json({
                message: "Librarian added successfully"
            });
        } catch (error) {
            console.error("Error adding librarian:", error);
            res.status(500).json({
                message: error.message || "Failed to add librarian"
            });
        }
    }
);


// UPDATE LIBRARIAN
router.put(
    "/librarians/:id",
    authMiddleware,
    roleMiddleware("admin"),
    async (req, res) => {
        try {
            const librarianId = Number(req.params.id);
            const { staff_id, full_name, email } = req.body;

            if (
                !Number.isInteger(librarianId) ||
                !staff_id ||
                !full_name ||
                !email
            ) {
                return res.status(400).json({
                    message: "Please provide valid librarian details"
                });
            }

            await pool.query(
                `CALL sp_update_librarian($1, $2, $3, $4)`,
                [librarianId, staff_id, full_name, email]
            );

            res.json({
                message: "Librarian updated successfully"
            });
        } catch (error) {
            console.error("Error updating librarian:", error);
            res.status(500).json({
                message: error.message || "Failed to update librarian"
            });
        }
    }
);

module.exports = router;
