const express = require("express");
const router = express.Router();

const pool = require("../config/db");
const authMiddleware = require("../middleware/authMiddleware");

router.use(authMiddleware);

const profileSources = {
    admin: {
        table: "admin",
        idColumn: "admin_id",
        accountColumn: "username",
        accountLabel: "Username",
        department: false
    },
    librarian: {
        table: "librarian",
        idColumn: "librarian_id",
        accountColumn: "staff_id",
        accountLabel: "Staff ID",
        department: false
    },
    student: {
        table: "student",
        idColumn: "student_id",
        accountColumn: "university_id",
        accountLabel: "University ID",
        department: true
    },
    faculty: {
        table: "faculty",
        idColumn: "faculty_id",
        accountColumn: "university_id",
        accountLabel: "University ID",
        department: true
    }
};

const getProfileSource = (role) => {
    const source = profileSources[role];
    if (!source) {
        const error = new Error("This account type does not have a profile.");
        error.status = 403;
        throw error;
    }
    return source;
};

router.get("/", async (req, res) => {
    try {
        const source = getProfileSource(req.user.role);
        const departmentSelection = source.department ? "department" : "NULL::text AS department";
        const defaultTheme = ["student", "faculty"].includes(req.user.role) ? "pixel-light" : "classic";
        const result = await pool.query(`
            SELECT
                ${source.idColumn} AS id,
                ${source.accountColumn}::text AS account_identifier,
                full_name,
                email,
                ${departmentSelection},
                profile_photo,
                COALESCE(theme_preference, $2) AS theme_preference
            FROM ${source.table}
            WHERE ${source.idColumn} = $1
        `, [req.user.userId, defaultTheme]);

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Your profile could not be found." });
        }

        res.json({
            profile: {
                ...result.rows[0],
                role: req.user.role,
                account_label: source.accountLabel
            }
        });
    } catch (error) {
        console.error("Get profile error:", error);
        res.status(error.status || 500).json({ message: error.message || "Failed to fetch your profile." });
    }
});

router.put("/preferences", async (req, res) => {
    try {
        const source = getProfileSource(req.user.role);
        const { theme_preference: theme } = req.body || {};
        if (!["classic", "pixel-light", "pixel-dark"].includes(theme)) {
            return res.status(400).json({ message: "Choose Classic, Pixel light, or Pixel dark." });
        }

        const result = await pool.query(`
            UPDATE ${source.table}
            SET theme_preference = $1
            WHERE ${source.idColumn} = $2
            RETURNING theme_preference
        `, [theme, req.user.userId]);
        if (!result.rowCount) {
            return res.status(404).json({ message: "Your profile could not be found." });
        }
        res.json({ theme_preference: result.rows[0].theme_preference });
    } catch (error) {
        console.error("Update profile preferences error:", error);
        res.status(500).json({ message: "Failed to save your theme preference." });
    }
});

const profileChangeFields = {
    admin: ["full_name", "email"],
    librarian: ["full_name", "email"],
    student: ["full_name", "email", "department"],
    faculty: ["full_name", "email", "department"]
};
const profileChangeLengths = { full_name: 100, email: 100, department: 100 };

router.post("/requests", async (req, res) => {
    try {
        const changes = req.body?.requested_changes;
        const reason = typeof req.body?.reason === "string" ? req.body.reason.trim() : "";
        const allowed = profileChangeFields[req.user.role];
        if (!allowed) {
            return res.status(403).json({ message: "This account cannot request profile changes." });
        }
        if (!changes || typeof changes !== "object" || Array.isArray(changes)) {
            return res.status(400).json({ message: "Provide at least one requested profile change." });
        }

        const normalized = {};
        for (const [field, value] of Object.entries(changes)) {
            if (
                !allowed.includes(field)
                || typeof value !== "string"
                || !value.trim()
                || value.trim().length > profileChangeLengths[field]
            ) {
                return res.status(400).json({ message: `The requested ${field} value is invalid.` });
            }
            normalized[field] = value.trim();
        }
        if (!Object.keys(normalized).length) {
            return res.status(400).json({ message: "Provide at least one requested profile change." });
        }
        if (normalized.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized.email)) {
            return res.status(400).json({ message: "Enter a valid email address." });
        }
        if (reason.length < 5 || reason.length > 1000) {
            return res.status(400).json({ message: "Explain the request in 5 to 1000 characters." });
        }

        const result = await pool.query(`
            INSERT INTO profile_change_request
                (requester_role, requester_user_id, requested_changes, reason)
            VALUES ($1, $2, $3::jsonb, $4)
            RETURNING request_id, request_status, created_at
        `, [req.user.role, req.user.userId, JSON.stringify(normalized), reason]);
        res.status(201).json({
            message: "Your profile-change request was sent to the library team.",
            request: result.rows[0]
        });
    } catch (error) {
        console.error("Submit profile change request error:", error);
        res.status(500).json({ message: "Failed to send your profile-change request." });
    }
});

router.get("/requests/mine", async (req, res) => {
    try {
        const result = await pool.query(`
            SELECT request_id, requested_changes, reason, request_status, reviewer_note, created_at, reviewed_at
            FROM profile_change_request
            WHERE requester_role = $1 AND requester_user_id = $2
            ORDER BY created_at DESC
            LIMIT 50
        `, [req.user.role, req.user.userId]);
        res.json(result.rows);
    } catch (error) {
        console.error("Get own profile change requests error:", error);
        res.status(500).json({ message: "Failed to fetch your profile-change requests." });
    }
});

router.get("/requests", async (req, res) => {
    if (!["admin", "librarian"].includes(req.user.role)) {
        return res.status(403).json({ message: "Only administrators and librarians can review profile requests." });
    }
    try {
        const result = await pool.query(`
            SELECT
                request.request_id,
                request.requester_role,
                request.requested_changes,
                request.reason,
                request.request_status,
                request.reviewer_note,
                request.created_at,
                request.reviewed_at,
                account.full_name AS requester_name,
                account.email AS requester_email,
                CASE
                    WHEN request.requester_role IN ('student', 'faculty') THEN account.university_id::text
                    WHEN request.requester_role = 'librarian' THEN account.staff_id::text
                    ELSE account.username::text
                END AS requester_identifier
            FROM profile_change_request request
            LEFT JOIN LATERAL (
                SELECT full_name, email, university_id, NULL::text AS staff_id, NULL::text AS username
                FROM student WHERE request.requester_role = 'student' AND student_id = request.requester_user_id
                UNION ALL
                SELECT full_name, email, university_id, NULL::text, NULL::text
                FROM faculty WHERE request.requester_role = 'faculty' AND faculty_id = request.requester_user_id
                UNION ALL
                SELECT full_name, email, NULL::text, staff_id::text, NULL::text
                FROM librarian WHERE request.requester_role = 'librarian' AND librarian_id = request.requester_user_id
                UNION ALL
                SELECT full_name, email, NULL::text, NULL::text, username
                FROM admin WHERE request.requester_role = 'admin' AND admin_id = request.requester_user_id
            ) account ON TRUE
            ORDER BY CASE WHEN request.request_status = 'PENDING' THEN 0 ELSE 1 END, request.created_at DESC
            LIMIT 200
        `);
        res.json(result.rows);
    } catch (error) {
        console.error("Get profile change requests error:", error);
        res.status(500).json({ message: "Failed to load profile-change requests." });
    }
});

router.put("/requests/:requestId", async (req, res) => {
    if (!["admin", "librarian"].includes(req.user.role)) {
        return res.status(403).json({ message: "Only administrators and librarians can review profile requests." });
    }
    const requestId = Number(req.params.requestId);
    const { status, reviewer_note: reviewerNote = "" } = req.body || {};
    if (!Number.isInteger(requestId) || requestId <= 0 || !["APPROVED", "REJECTED"].includes(status)) {
        return res.status(400).json({ message: "Choose a valid request and approve or reject it." });
    }
    if (typeof reviewerNote !== "string" || reviewerNote.length > 1000) {
        return res.status(400).json({ message: "Reviewer note must be 1000 characters or fewer." });
    }

    const client = await pool.connect();
    try {
        await client.query("BEGIN");
        const selected = await client.query(
            "SELECT * FROM profile_change_request WHERE request_id = $1 FOR UPDATE",
            [requestId]
        );
        if (!selected.rowCount) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Profile-change request not found." });
        }
        const request = selected.rows[0];
        if (request.request_status !== "PENDING") {
            await client.query("ROLLBACK");
            return res.status(409).json({ message: "This profile-change request has already been reviewed." });
        }

        if (status === "APPROVED") {
            const source = getProfileSource(request.requester_role);
            const fields = profileChangeFields[request.requester_role];
            const updates = Object.entries(request.requested_changes).filter(([field]) => fields.includes(field));
            if (!updates.length) {
                throw new Error("The requested profile changes are no longer valid.");
            }
            const assignments = updates.map(([field], index) => `${field} = $${index + 1}`);
            const updated = await client.query(
                `UPDATE ${source.table} SET ${assignments.join(", ")} WHERE ${source.idColumn} = $${updates.length + 1}`,
                [...updates.map(([, value]) => value), request.requester_user_id]
            );
            if (!updated.rowCount) {
                throw new Error("The member account for this request could not be found.");
            }
        }

        await client.query(`
            UPDATE profile_change_request
            SET request_status = $1,
                reviewed_by_role = $2,
                reviewed_by_user_id = $3,
                reviewer_note = NULLIF($4, ''),
                reviewed_at = now()
            WHERE request_id = $5
        `, [status, req.user.role, req.user.userId, reviewerNote.trim(), requestId]);
        await client.query("COMMIT");
        res.json({ message: `Profile-change request ${status.toLowerCase()}.` });
    } catch (error) {
        await client.query("ROLLBACK");
        console.error("Review profile change request error:", error);
        res.status(error.code === "23505" ? 409 : 500).json({
            message: error.code === "23505"
                ? "That email address is already used by another account."
                : error.message || "Failed to review the profile-change request."
        });
    } finally {
        client.release();
    }
});

router.put("/photo", async (req, res) => {
    try {
        const source = getProfileSource(req.user.role);
        const hasImage = Object.prototype.hasOwnProperty.call(req.body || {}, "image");
        const hasAvatar = Object.prototype.hasOwnProperty.call(req.body || {}, "avatar");
        if (hasImage === hasAvatar) {
            return res.status(400).json({ message: "Choose an uploaded image, a listed avatar, or remove your current photo." });
        }
        let photoValue = null;

        if (hasAvatar) {
            const avatar = req.body.avatar;
            if (typeof avatar !== "string" || !/^\/avatars\/cat-avatar-(?:0[1-9]|[1-5]\d|60)\.png$/.test(avatar)) {
                return res.status(400).json({ message: "Choose one of the listed cartoon avatars." });
            }
            photoValue = avatar;
        } else if (req.body.image !== null && req.body.image !== undefined) {
            const image = req.body.image;
            if (typeof image !== "string" || image.length > 3 * 1024 * 1024) {
                return res.status(400).json({ message: "Choose an image smaller than 2 MB." });
            }

            const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(image);
            if (!match) {
                return res.status(400).json({ message: "Use a JPEG, PNG, or WebP image." });
            }

            const buffer = Buffer.from(match[2], "base64");
            if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
                return res.status(400).json({ message: "Choose an image smaller than 2 MB." });
            }

            const isJpeg = match[1] === "image/jpeg"
                && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
            const isPng = match[1] === "image/png"
                && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
            const isWebp = match[1] === "image/webp"
                && buffer.toString("ascii", 0, 4) === "RIFF"
                && buffer.toString("ascii", 8, 12) === "WEBP";

            if (!isJpeg && !isPng && !isWebp) {
                return res.status(400).json({ message: "The selected file is not a valid supported image." });
            }
            photoValue = image;
        }

        const result = await pool.query(`
            UPDATE ${source.table}
            SET profile_photo = $1
            WHERE ${source.idColumn} = $2
            RETURNING profile_photo
        `, [photoValue, req.user.userId]);

        if (result.rowCount === 0) {
            return res.status(404).json({ message: "Your profile could not be found." });
        }

        res.json({
            message: photoValue ? "Profile photo updated." : "Profile photo removed.",
            profile_photo: result.rows[0].profile_photo
        });
    } catch (error) {
        console.error("Update profile photo error:", error);
        res.status(error.status || 500).json({ message: error.message || "Failed to update your profile photo." });
    }
});

module.exports = router;
