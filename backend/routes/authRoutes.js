
const express = require("express");
const jwt = require("jsonwebtoken");
const pool = require("../config/db");

const router = express.Router();

router.post("/login", async (req, res) => {
    try {
        const { identifier, password } = req.body;

        if (!identifier || !password) {
            return res.status(400).json({
                message: "Please enter your ID/username and password."
            });
        }

        // Call the PostgreSQL login function
        const result = await pool.query(
            "SELECT * FROM fn_login($1, $2)",
            [identifier, password]
        );

        // No matching user
        if (result.rows.length === 0) {
            return res.status(401).json({
                message: "Invalid username/ID or password."
            });
        }

        const user = result.rows[0];

        // Generate login token
        const token = jwt.sign(
            {
                userId: user.user_id,
                role: user.role.toLowerCase(),
                fullName: user.full_name
            },
            process.env.JWT_SECRET,
            { expiresIn: "2h" }
        );

        res.json({
            message: "Login successful!",
            token: token,
            user: {
                id: user.user_id,
                name: user.full_name,
                role: user.role.toLowerCase()
            }
        });

    } catch (error) {
        console.error("Login error:", error);

        res.status(500).json({
            message: "An error occurred during login."
        });
    }
});

module.exports = router;
