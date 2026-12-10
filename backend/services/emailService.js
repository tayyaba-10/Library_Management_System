const nodemailer = require("nodemailer");

class EmailConfigurationError extends Error {
    constructor(message) {
        super(message);
        this.status = 503;
    }
}

function createEmailTransport() {
    const host = process.env.SMTP_HOST;
    const port = Number(process.env.SMTP_PORT || 587);
    const from = process.env.MAIL_FROM;
    if (!host || !Number.isInteger(port) || port < 1 || port > 65535 || !from) {
        throw new EmailConfigurationError(
            "Email is not configured. Set SMTP_HOST, SMTP_PORT, and MAIL_FROM in backend/.env."
        );
    }
    if (Boolean(process.env.SMTP_USER) !== Boolean(process.env.SMTP_PASSWORD)) {
        throw new EmailConfigurationError("Set both SMTP_USER and SMTP_PASSWORD, or leave both blank for an unauthenticated local mail server.");
    }

    return {
        from,
        transporter: nodemailer.createTransport({
            host,
            port,
            secure: String(process.env.SMTP_SECURE || "").toLowerCase() === "true",
            ...(process.env.SMTP_USER ? {
                auth: {
                    user: process.env.SMTP_USER,
                    pass: process.env.SMTP_PASSWORD
                }
            } : {}),
            connectionTimeout: 10000,
            greetingTimeout: 10000,
            socketTimeout: 20000
        })
    };
}

module.exports = { createEmailTransport, EmailConfigurationError };
