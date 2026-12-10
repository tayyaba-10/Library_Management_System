const authenticateToken = require("./middleware/authMiddleware");
const express = require("express");
const authorizeRoles = require("./middleware/roleMiddleware");
const cors = require("cors");
const adminRoutes = require("./routes/adminRoutes");
const librarianRoutes = require("./routes/librarianRoutes");
const borrowerRoutes = require("./routes/borrowerRoutes");
const profileRoutes = require("./routes/profileRoutes");
require("dotenv").config();

const pool = require("./config/db");
const authRoutes = require("./routes/authRoutes");

const app = express();

app.use(cors());
app.use(express.json({ limit: "4mb" }));
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/librarian", librarianRoutes);
app.use("/api/borrower", borrowerRoutes);
app.use("/api/profile", profileRoutes);

app.get("/", (req, res) => {
    res.send("Library Management System API is running!");
});

app.get("/test-db",authenticateToken, async (req, res) => {
    try {
        const result = await pool.query("SELECT current_database()");
        res.json({
            message: "Database connected successfully!",
            database: result.rows[0].current_database
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            message: "Database connection failed"
        });
    }
});
app.get(
    "/admin-test",
    authenticateToken,
    authorizeRoles("admin"),
    (req, res) => {
        res.json({
            message: "Welcome Admin! You have access."
        });
    }
);

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
});
