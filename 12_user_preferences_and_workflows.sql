BEGIN;

ALTER TABLE admin
    ADD COLUMN IF NOT EXISTS theme_preference VARCHAR(20);

ALTER TABLE librarian
    ADD COLUMN IF NOT EXISTS theme_preference VARCHAR(20);

ALTER TABLE student
    ADD COLUMN IF NOT EXISTS theme_preference VARCHAR(20);

ALTER TABLE faculty
    ADD COLUMN IF NOT EXISTS theme_preference VARCHAR(20);

DO $$
DECLARE
    profile_table TEXT;
BEGIN
    FOREACH profile_table IN ARRAY ARRAY['admin', 'librarian', 'student', 'faculty'] LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_constraint
            WHERE conname = profile_table || '_theme_preference_check'
              AND conrelid = profile_table::regclass
        ) THEN
            EXECUTE format(
                'ALTER TABLE %I ADD CONSTRAINT %I CHECK (theme_preference IS NULL OR theme_preference IN (''classic'', ''pixel-light'', ''pixel-dark''))',
                profile_table,
                profile_table || '_theme_preference_check'
            );
        END IF;
    END LOOP;
END $$;

CREATE TABLE IF NOT EXISTS profile_change_request (
    request_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    requester_role VARCHAR(20) NOT NULL CHECK (requester_role IN ('admin', 'librarian', 'student', 'faculty')),
    requester_user_id INT NOT NULL,
    requested_changes JSONB NOT NULL CHECK (jsonb_typeof(requested_changes) = 'object'),
    reason TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 5 AND 1000),
    request_status VARCHAR(20) NOT NULL DEFAULT 'PENDING'
        CHECK (request_status IN ('PENDING', 'APPROVED', 'REJECTED')),
    reviewed_by_role VARCHAR(20) CHECK (reviewed_by_role IN ('admin', 'librarian')),
    reviewed_by_user_id INT,
    reviewer_note TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reviewed_at TIMESTAMPTZ,
    CHECK (
        (request_status = 'PENDING' AND reviewed_by_role IS NULL AND reviewed_by_user_id IS NULL AND reviewed_at IS NULL)
        OR
        (request_status <> 'PENDING' AND reviewed_by_role IS NOT NULL AND reviewed_by_user_id IS NOT NULL AND reviewed_at IS NOT NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_profile_change_request_status_created
    ON profile_change_request (request_status, created_at DESC);

CREATE TABLE IF NOT EXISTS library_email_log (
    email_log_id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notification_type VARCHAR(30) NOT NULL
        CHECK (notification_type IN ('OVERDUE_REMINDER', 'DAMAGE_NOTICE', 'RESERVATION_AVAILABLE')),
    loan_id INT REFERENCES loan(loan_id),
    reservation_id INT REFERENCES reservation(reservation_id),
    recipient_email VARCHAR(255) NOT NULL,
    sent_by_librarian_id INT NOT NULL REFERENCES librarian(librarian_id),
    provider_message_id TEXT,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK ((loan_id IS NOT NULL)::INT + (reservation_id IS NOT NULL)::INT = 1),
    CHECK (
        (notification_type = 'RESERVATION_AVAILABLE' AND reservation_id IS NOT NULL AND loan_id IS NULL)
        OR
        (notification_type IN ('OVERDUE_REMINDER', 'DAMAGE_NOTICE') AND loan_id IS NOT NULL AND reservation_id IS NULL)
    )
);

CREATE INDEX IF NOT EXISTS idx_library_email_log_loan_sent
    ON library_email_log (notification_type, loan_id, sent_at DESC);

CREATE INDEX IF NOT EXISTS idx_library_email_log_reservation_sent
    ON library_email_log (notification_type, reservation_id, sent_at DESC);

COMMIT;
