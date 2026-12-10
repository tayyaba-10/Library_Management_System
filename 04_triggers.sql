--------------* TRIGGERS *----------------

--------- LOAN  -  BEFORE INSERT -----------------
-- Rules checked when a book is issued:
--   * a new loan must start unreturned and undamaged
--   * a copy must be available (row is locked so two librarians
--     cannot take the last copy at the same time)
--   * BR6: a student can hold only ONE book at a time
--   * BR7: the same person can issue the same title at most 5 times
--   * REISSUE: only allowed right after an ON-TIME return of that title
--   * due_date is set automatically: student +14 days, faculty +25 days

CREATE OR REPLACE FUNCTION trg_loan_before_insert() RETURNS trigger AS $$
DECLARE
    v_available INT;
    v_times     INT;
    v_prev      loan%ROWTYPE;
BEGIN
    IF NEW.returned_at IS NOT NULL OR NEW.damage_status <> 'NONE' THEN
        RAISE EXCEPTION 'A new loan must start as not returned and not damaged';
    END IF;

    SELECT available_quantity INTO v_available
    FROM   book WHERE book_id = NEW.book_id
    FOR UPDATE;                                   -- lock this book row

    IF v_available IS NULL THEN
        RAISE EXCEPTION 'Book % does not exist', NEW.book_id;
    END IF;
    IF v_available < 1 THEN
        RAISE EXCEPTION 'No copy of book % is available right now', NEW.book_id;
    END IF;

    -- BR6: student can hold only one book
    IF NEW.student_id IS NOT NULL AND EXISTS (
           SELECT 1 FROM loan
           WHERE  student_id = NEW.student_id AND returned_at IS NULL) THEN
        RAISE EXCEPTION 'Student % already has an unreturned book', NEW.student_id;
    END IF;

    -- BR7: max 5 issues of the same title per person (re-issues count)
    SELECT COUNT(*) INTO v_times
    FROM   loan
    WHERE  book_id    = NEW.book_id
      AND  student_id IS NOT DISTINCT FROM NEW.student_id
      AND  faculty_id IS NOT DISTINCT FROM NEW.faculty_id;
    IF v_times >= 5 THEN
        RAISE EXCEPTION 'This borrower has already issued book % 5 times', NEW.book_id;
    END IF;

    -- REISSUE: previous loan of this title must exist and have been
    -- returned on or before its due date, just now (within 1 day)
    IF NEW.issue_type = 'REISSUE' THEN
        SELECT * INTO v_prev
        FROM   loan
        WHERE  book_id    = NEW.book_id
          AND  student_id IS NOT DISTINCT FROM NEW.student_id
          AND  faculty_id IS NOT DISTINCT FROM NEW.faculty_id
        ORDER BY issued_at DESC
        LIMIT 1;

        IF NOT FOUND THEN
            RAISE EXCEPTION 'Cannot re-issue: no earlier loan of this book by this borrower';
        END IF;
        IF v_prev.returned_at IS NULL THEN
            RAISE EXCEPTION 'Cannot re-issue: the earlier loan has not been returned';
        END IF;
        IF v_prev.returned_at::date > v_prev.due_date THEN
            RAISE EXCEPTION 'Cannot re-issue: the earlier loan was returned after its due date';
        END IF;
        IF NEW.issued_at - v_prev.returned_at > INTERVAL '1 day' THEN
            RAISE EXCEPTION 'Cannot re-issue: the earlier loan was returned too long ago';
        END IF;
    END IF;

    -- due date: 14 days for students, 25 for faculty
    NEW.due_date := NEW.issued_at::date
                    + CASE WHEN NEW.student_id IS NOT NULL THEN 14 ELSE 25 END;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

--DROP TRIGGER IF EXISTS loan_before_insert ON loan;
CREATE TRIGGER loan_before_insert
    BEFORE INSERT ON loan
    FOR EACH ROW EXECUTE FUNCTION trg_loan_before_insert();


--------------- LOAN  -  AFTER INSERT --------------
--   * one copy leaves the shelf  -> available_quantity - 1
--   * if this borrower had an ACTIVE reservation for the book,
--     mark it FULFILLED

CREATE OR REPLACE FUNCTION trg_loan_after_insert() RETURNS trigger AS $$
BEGIN
    UPDATE book
    SET    available_quantity = available_quantity - 1
    WHERE  book_id = NEW.book_id;

    UPDATE reservation
    SET    reservation_status = 'FULFILLED'
    WHERE  book_id    = NEW.book_id
      AND  reservation_status = 'ACTIVE'
      AND  student_id IS NOT DISTINCT FROM NEW.student_id
      AND  faculty_id IS NOT DISTINCT FROM NEW.faculty_id;

    RETURN NULL;          -- return value is ignored in AFTER triggers
END;
$$ LANGUAGE plpgsql;

--DROP TRIGGER IF EXISTS loan_after_insert ON loan;
CREATE TRIGGER loan_after_insert
    AFTER INSERT ON loan
    FOR EACH ROW EXECUTE FUNCTION trg_loan_after_insert();


--------------- LOAN  -  BEFORE UPDATE -----------------
-- Rules checked when a loan is changed (return, damage report):
--   * book, borrower and issue date can never change
--   * once returned, the return time cannot be changed
--   * damage can ONLY be reported at the moment of return,
--     and must start as PENDING
--   * damage status may only move along:
--        PENDING   -> CONFIRMED or DISPUTED
--        DISPUTED  -> CONFIRMED (charge upheld) or NONE (dispute accepted)
--        CONFIRMED -> POSTED
--   * timestamps are filled in automatically

CREATE OR REPLACE FUNCTION trg_loan_before_update() RETURNS trigger AS $$
BEGIN
    IF NEW.book_id <> OLD.book_id
       OR NEW.student_id IS DISTINCT FROM OLD.student_id
       OR NEW.faculty_id IS DISTINCT FROM OLD.faculty_id
       OR NEW.issued_at  <> OLD.issued_at THEN
        RAISE EXCEPTION 'Book, borrower and issue date of a loan cannot be changed';
    END IF;

    IF OLD.returned_at IS NOT NULL
       AND NEW.returned_at IS DISTINCT FROM OLD.returned_at THEN
        RAISE EXCEPTION 'Loan % was already returned', OLD.loan_id;
    END IF;

    IF OLD.damage_status = 'NONE' AND NEW.damage_status <> 'NONE' THEN
        IF NOT (OLD.returned_at IS NULL AND NEW.returned_at IS NOT NULL) THEN
            RAISE EXCEPTION 'Damage can only be reported at the moment the book is returned';
        END IF;
        IF NEW.damage_status <> 'PENDING' THEN
            RAISE EXCEPTION 'A new damage report must start as PENDING';
        END IF;
    ELSIF OLD.damage_status <> NEW.damage_status THEN
        IF NOT (   (OLD.damage_status = 'PENDING'   AND NEW.damage_status IN ('CONFIRMED', 'DISPUTED'))
                OR (OLD.damage_status = 'DISPUTED'  AND NEW.damage_status IN ('CONFIRMED', 'NONE'))
                OR (OLD.damage_status = 'CONFIRMED' AND NEW.damage_status = 'POSTED')) THEN
            RAISE EXCEPTION 'Invalid damage status change: % -> %', OLD.damage_status, NEW.damage_status;
        END IF;
    END IF;

    -- automatic timestamps
    IF NEW.damage_status = 'PENDING'   AND NEW.damage_email_sent_at IS NULL THEN
        NEW.damage_email_sent_at := now();
    END IF;
    IF NEW.damage_status = 'CONFIRMED' AND NEW.damage_confirmed_at IS NULL THEN
        NEW.damage_confirmed_at := now();
    END IF;
    IF NEW.damage_status = 'POSTED'    AND NEW.damage_posted_at IS NULL THEN
        NEW.damage_posted_at := now();
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

--DROP TRIGGER IF EXISTS loan_before_update ON loan;
CREATE TRIGGER loan_before_update
    BEFORE UPDATE ON loan
    FOR EACH ROW EXECUTE FUNCTION trg_loan_before_update();


--------------- LOAN  -  AFTER UPDATE -------------------
--   * normal return  -> available_quantity + 1
--   * damaged return -> the copy goes to damaged_quantity instead
--                       (BR10: it is NOT available until repaired)
-- WHEN (...) makes the trigger run only for that one situation.

CREATE OR REPLACE FUNCTION trg_loan_after_return() RETURNS trigger AS $$
BEGIN
    IF NEW.damage_status = 'NONE' THEN
        UPDATE book SET available_quantity = available_quantity + 1
        WHERE  book_id = NEW.book_id;
    ELSE
        UPDATE book SET damaged_quantity = damaged_quantity + 1
        WHERE  book_id = NEW.book_id;
    END IF;
    RETURN NULL;
END;
$$ LANGUAGE plpgsql;

--DROP TRIGGER IF EXISTS loan_after_return ON loan;
CREATE TRIGGER loan_after_return
    AFTER UPDATE ON loan
    FOR EACH ROW
    WHEN (OLD.returned_at IS NULL AND NEW.returned_at IS NOT NULL)
    EXECUTE FUNCTION trg_loan_after_return();


------------ RESERVATION  -  BEFORE INSERT -------------------------
-- Rules checked when a book is reserved:
--   * BR9: only allowed when NO copy is available
--   * the borrower must not already be holding that book
--   * no second ACTIVE reservation for the same book by the same person
--   * a new reservation always starts ACTIVE
--   * expires_at defaults to reserved_at + 7 days

CREATE OR REPLACE FUNCTION trg_reservation_before_insert() RETURNS trigger AS $$
DECLARE
    v_available INT;
BEGIN
    SELECT available_quantity INTO v_available
    FROM   book WHERE book_id = NEW.book_id
    FOR UPDATE;

    IF v_available IS NULL THEN
        RAISE EXCEPTION 'Book % does not exist', NEW.book_id;
    END IF;
    IF v_available > 0 THEN
        RAISE EXCEPTION 'Book % has % copy(ies) available - borrow it instead of reserving',
                        NEW.book_id, v_available;
    END IF;

    IF EXISTS (SELECT 1 FROM loan
               WHERE  book_id = NEW.book_id AND returned_at IS NULL
                 AND  student_id IS NOT DISTINCT FROM NEW.student_id
                 AND  faculty_id IS NOT DISTINCT FROM NEW.faculty_id) THEN
        RAISE EXCEPTION 'This borrower already has this book';
    END IF;

    IF EXISTS (SELECT 1 FROM reservation
               WHERE  book_id = NEW.book_id AND reservation_status = 'ACTIVE'
                 AND  student_id IS NOT DISTINCT FROM NEW.student_id
                 AND  faculty_id IS NOT DISTINCT FROM NEW.faculty_id) THEN
        RAISE EXCEPTION 'This borrower already has an active reservation for this book';
    END IF;

    NEW.reservation_status := 'ACTIVE';
    IF NEW.expires_at IS NULL THEN
        NEW.expires_at := NEW.reserved_at + INTERVAL '7 days';
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

--DROP TRIGGER IF EXISTS reservation_before_insert ON reservation;
CREATE TRIGGER reservation_before_insert
    BEFORE INSERT ON reservation
    FOR EACH ROW EXECUTE FUNCTION trg_reservation_before_insert();


------------------ RESERVATION  -  BEFORE UPDATE ---------------------
-- Only an ACTIVE reservation can change status
-- (FULFILLED / CANCELLED / EXPIRED are final).

CREATE OR REPLACE FUNCTION trg_reservation_before_update() RETURNS trigger AS $$
BEGIN
    IF NEW.book_id <> OLD.book_id
       OR NEW.student_id IS DISTINCT FROM OLD.student_id
       OR NEW.faculty_id IS DISTINCT FROM OLD.faculty_id THEN
        RAISE EXCEPTION 'Book and borrower of a reservation cannot be changed';
    END IF;
    IF OLD.reservation_status <> 'ACTIVE'
       AND NEW.reservation_status <> OLD.reservation_status THEN
        RAISE EXCEPTION 'A % reservation can no longer change', OLD.reservation_status;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

--DROP TRIGGER IF EXISTS reservation_before_update ON reservation;
CREATE TRIGGER reservation_before_update
    BEFORE UPDATE ON reservation
    FOR EACH ROW EXECUTE FUNCTION trg_reservation_before_update();

	