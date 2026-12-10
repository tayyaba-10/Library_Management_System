-- Requirement (Milestone 1):
--   "If no copy of a title is available, a student or faculty member
--    can reserve it and is emailed when a copy is returned.
--    A reservation expires if it is not collected in time."
--
-- How it works here:
--   1. A copy is returned (normal return, not damaged)
--        -> the FIRST waiting reservation for that title is notified:
--           notified_at = now()  (this is the "email sent at" time, like
--           damage_email_sent_at on loan) and a collection window starts:
--           expires_at = now() + 3 days   <-- change the 3 if needed
--   2. While the window is open, that copy is ON HOLD: nobody else
--      can borrow it (only the person who reserved it).
--   3. If the person borrows it         -> reservation becomes FULFILLED
--      If the window passes (not collected) -> expire_reservations()
--      marks it EXPIRED and the NEXT person in the queue is notified.
--      If the person cancels            -> next person is notified.
--
-- The real email is sent by the application: it reads the view
-- v_reservation_notifications. In SQL we only record it, and show a
-- NOTICE message so you can see it happen when testing.
--------------------


-- New column: when the borrower was told their copy is ready.
ALTER TABLE reservation ADD COLUMN IF NOT EXISTS notified_at TIMESTAMP;


-- -----------------------------------------------------
-- notify_next_reservation(book_id)
-- Tells the first waiting person (earliest reservation) that a copy
-- is ready, but only if a copy is really free (not already promised
-- to someone who was notified earlier).
-- Returns the reservation_id that was notified, or NULL.
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION notify_next_reservation(p_book_id INT) RETURNS INT AS $$
DECLARE
    v_free   INT;
    v_held   INT;
    v_res    reservation%ROWTYPE;
    v_email  TEXT;
    v_title  TEXT;
BEGIN
    SELECT available_quantity INTO v_free
    FROM   book WHERE book_id = p_book_id
    FOR UPDATE;

    -- copies already promised to a notified person whose window is still open
    SELECT COUNT(*) INTO v_held
    FROM   reservation
    WHERE  book_id = p_book_id
      AND  reservation_status = 'ACTIVE'
      AND  notified_at IS NOT NULL
      AND  expires_at > now();

    IF v_free IS NULL OR v_free - v_held < 1 THEN
        RETURN NULL;                                   -- no free copy
    END IF;

    SELECT * INTO v_res
    FROM   reservation
    WHERE  book_id = p_book_id
      AND  reservation_status = 'ACTIVE'
      AND  notified_at IS NULL
    ORDER BY reserved_at, reservation_id               -- first come, first served
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN NULL;                                   -- nobody waiting
    END IF;

    UPDATE reservation
    SET    notified_at = now(),
           expires_at  = now() + INTERVAL '3 days'     -- collection window
    WHERE  reservation_id = v_res.reservation_id;

    SELECT COALESCE(s.email, f.email), b.title
    INTO   v_email, v_title
    FROM   reservation r
    JOIN   book b          ON b.book_id    = r.book_id
    LEFT JOIN student s    ON s.student_id = r.student_id
    LEFT JOIN faculty f    ON f.faculty_id = r.faculty_id
    WHERE  r.reservation_id = v_res.reservation_id;

    RAISE NOTICE 'EMAIL to %: "%" is ready for you - collect it within 3 days', v_email, v_title;
    RETURN v_res.reservation_id;
END;
$$ LANGUAGE plpgsql;


-- -----------------------------------------------------
-- TRIGGER: a copy is returned (not damaged) -> notify next in queue
-- Fires AFTER loan_after_return (triggers on the same event run in
-- alphabetical order, and that one adds the copy back to the stock).
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION trg_loan_notify_reservation() RETURNS trigger AS $$
BEGIN
    PERFORM notify_next_reservation(NEW.book_id);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS loan_notify_reservation ON loan;
CREATE TRIGGER loan_notify_reservation
    AFTER UPDATE ON loan
    FOR EACH ROW
    WHEN (OLD.returned_at IS NULL AND NEW.returned_at IS NOT NULL
          AND NEW.damage_status = 'NONE')
    EXECUTE FUNCTION trg_loan_notify_reservation();


-- -----------------------------------------------------
-- TRIGGER: hold the copy for the person who was notified
-- Before a loan is saved: if the only free copies are promised to
-- OTHER people (notified, window still open), refuse the loan.
-- Side effect: a returned book cannot be re-issued to the same person
-- if someone else is waiting for it.
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION trg_loan_hold_check() RETURNS trigger AS $$
DECLARE
    v_free INT;
    v_held INT;
BEGIN
    SELECT available_quantity INTO v_free FROM book WHERE book_id = NEW.book_id;

    SELECT COUNT(*) INTO v_held
    FROM   reservation
    WHERE  book_id = NEW.book_id
      AND  reservation_status = 'ACTIVE'
      AND  notified_at IS NOT NULL
      AND  expires_at > now()
      AND  NOT (student_id IS NOT DISTINCT FROM NEW.student_id
            AND faculty_id IS NOT DISTINCT FROM NEW.faculty_id);   -- others only

    IF v_free - v_held < 1 THEN
        RAISE EXCEPTION 'The free copy of book % is on hold for a reservation', NEW.book_id;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS loan_before_insert_hold ON loan;
CREATE TRIGGER loan_before_insert_hold
    BEFORE INSERT ON loan
    FOR EACH ROW EXECUTE FUNCTION trg_loan_hold_check();


-- -----------------------------------------------------
-- TRIGGER: a notified person cancels -> next person is notified
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION trg_reservation_after_cancel() RETURNS trigger AS $$
BEGIN
    PERFORM notify_next_reservation(NEW.book_id);
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS reservation_after_cancel ON reservation;
CREATE TRIGGER reservation_after_cancel
    AFTER UPDATE ON reservation
    FOR EACH ROW
    WHEN (OLD.reservation_status = 'ACTIVE' AND NEW.reservation_status = 'CANCELLED'
          AND OLD.notified_at IS NOT NULL)
    EXECUTE FUNCTION trg_reservation_after_cancel();


-- -----------------------------------------------------
-- expire_reservations()
-- Marks every ACTIVE reservation whose expires_at has passed as EXPIRED,
-- then tells the next person in the queue for each affected book.
-- Returns how many reservations expired.
-- PostgreSQL has no built-in scheduler: call it from the application
-- every few minutes (or with the pg_cron extension). To try it by hand:
--      SELECT expire_reservations();
-- -----------------------------------------------------
CREATE OR REPLACE FUNCTION expire_reservations() RETURNS INT AS $$
DECLARE
    v_books INT[];
    v_book  INT;
    v_count INT;
BEGIN
    WITH expired AS (
        UPDATE reservation
        SET    reservation_status = 'EXPIRED'
        WHERE  reservation_status = 'ACTIVE'
          AND  expires_at < now()
        RETURNING book_id
    )
    SELECT array_agg(book_id), COUNT(*) INTO v_books, v_count FROM expired;

    FOR v_book IN SELECT DISTINCT unnest(v_books) LOOP
        PERFORM notify_next_reservation(v_book);
    END LOOP;

    RETURN v_count;
END;
$$ LANGUAGE plpgsql;


-- -----------------------------------------------------
-- View for the application: who must be emailed, and by when.
-- -----------------------------------------------------
CREATE OR REPLACE VIEW v_reservation_notifications AS
SELECT  r.reservation_id,
        CASE WHEN r.student_id IS NOT NULL THEN 'Student' ELSE 'Faculty' END AS borrower_type,
        COALESCE(s.full_name, f.full_name) AS borrower_name,
        COALESCE(s.email,     f.email)     AS borrower_email,
        b.title,
        r.notified_at,
        r.expires_at AS collect_before
FROM    reservation r
JOIN    book b          ON b.book_id    = r.book_id
LEFT JOIN student s     ON s.student_id = r.student_id
LEFT JOIN faculty f     ON f.faculty_id = r.faculty_id
WHERE   r.reservation_status = 'ACTIVE'
  AND   r.notified_at IS NOT NULL;