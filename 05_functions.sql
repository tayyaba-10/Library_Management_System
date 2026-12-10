-- =====================================================================
-- 05_functions.sql  -  helper functions (read-only, no table changes)
-- Run after the triggers and before the procedures are CALLed.
-- Business rule: late fee is Rs 100 for every day after the due date (BR8).
-- =====================================================================

-- Late fee for a return (or "so far" if you pass now()).
CREATE OR REPLACE FUNCTION fn_late_fee(p_due_date date, p_returned_at timestamptz)
RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT GREATEST(0, p_returned_at::date - p_due_date) * 100::numeric;
$$;

-- Late fee of one loan (uses today's date while the book is still out).
CREATE OR REPLACE FUNCTION fn_loan_late_fee(p_loan_id integer)
RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT fn_late_fee(l.due_date, COALESCE(l.returned_at, now()))
    FROM   loan l
    WHERE  l.loan_id = p_loan_id;
$$;

-- Damage charge of one loan = book price once the borrower confirmed it
-- (CONFIRMED) or it was posted to the ledger (POSTED); otherwise 0 (BR11).
CREATE OR REPLACE FUNCTION fn_damage_charge(p_loan_id integer)
RETURNS numeric
LANGUAGE sql STABLE AS $$
    SELECT CASE WHEN l.damage_status IN ('CONFIRMED', 'POSTED') THEN b.price ELSE 0 END
    FROM   loan l
    JOIN   book b ON b.book_id = l.book_id
    WHERE  l.loan_id = p_loan_id;
$$;

-- 13-digit barcode with a correct EAN-13 check digit?
CREATE OR REPLACE FUNCTION fn_valid_barcode(p_barcode text)
RETURNS boolean
LANGUAGE sql IMMUTABLE AS $$
    SELECT p_barcode ~ '^[0-9]{13}$'
       AND (10 - (SELECT sum(substr(p_barcode, i, 1)::int * CASE WHEN i % 2 = 1 THEN 1 ELSE 3 END)
                  FROM generate_series(1, 12) AS i) % 10) % 10 = substr(p_barcode, 13, 1)::int;
$$;

-- Barcode -> book_id. Raises a clear error if the barcode is unknown.
CREATE OR REPLACE FUNCTION fn_book_id_by_barcode(p_barcode text)
RETURNS integer
LANGUAGE plpgsql STABLE AS $$
DECLARE
    v_id integer;
BEGIN
    SELECT book_id INTO v_id FROM book WHERE barcode = trim(p_barcode);
    IF v_id IS NULL THEN
        RAISE EXCEPTION 'No book with barcode %', p_barcode;
    END IF;
    RETURN v_id;
END;
$$;

-- University ID -> who is it? Returns 'Student' or 'Faculty' plus the table id.
CREATE OR REPLACE FUNCTION fn_find_borrower(p_university_id text)
RETURNS TABLE (borrower_type text, borrower_id integer, full_name text)
LANGUAGE plpgsql STABLE AS $$
BEGIN
    RETURN QUERY
        SELECT 'Student'::text, s.student_id, s.full_name::text
        FROM   student s WHERE s.university_id = trim(p_university_id);
    IF FOUND THEN RETURN; END IF;

    RETURN QUERY
        SELECT 'Faculty'::text, f.faculty_id, f.full_name::text
        FROM   faculty f WHERE f.university_id = trim(p_university_id);
    IF FOUND THEN RETURN; END IF;

    RAISE EXCEPTION 'No student or faculty member with university ID %', p_university_id;
END;
$$;

-- How many times has this person issued this title (re-issues included)? BR7 limit is 5.
CREATE OR REPLACE FUNCTION fn_issue_count(p_university_id text, p_book_id integer)
RETURNS integer
LANGUAGE sql STABLE AS $$
    SELECT count(*)::integer
    FROM   loan l, fn_find_borrower(p_university_id) fb
    WHERE  l.book_id = p_book_id
      AND  ((fb.borrower_type = 'Student' AND l.student_id = fb.borrower_id)
         OR (fb.borrower_type = 'Faculty' AND l.faculty_id = fb.borrower_id));
$$;

-- Money owed by one borrower: late fees + confirmed/posted damage charges.
-- p_borrower_type = 'Student' | 'Faculty', p_borrower_id = student_id / faculty_id.
CREATE OR REPLACE FUNCTION fn_borrower_charges(p_borrower_type text, p_borrower_id integer)
RETURNS TABLE (late_fees numeric, damage_charges numeric, total numeric)
LANGUAGE sql STABLE AS $$
    SELECT COALESCE(SUM(fn_loan_late_fee(l.loan_id)), 0),
           COALESCE(SUM(fn_damage_charge(l.loan_id)), 0),
           COALESCE(SUM(fn_loan_late_fee(l.loan_id) + fn_damage_charge(l.loan_id)), 0)
    FROM   loan l
    WHERE  (upper(p_borrower_type) = 'STUDENT' AND l.student_id = p_borrower_id)
        OR (upper(p_borrower_type) = 'FACULTY' AND l.faculty_id = p_borrower_id);
$$;

-- Place in the waiting line of an ACTIVE reservation (1 = first). NULL if not ACTIVE.
CREATE OR REPLACE FUNCTION fn_queue_position(p_reservation_id integer)
RETURNS integer
LANGUAGE sql STABLE AS $$
    SELECT (SELECT count(*)
            FROM   reservation r2
            WHERE  r2.book_id = r.book_id
              AND  r2.reservation_status = 'ACTIVE'
              AND  (r2.reserved_at, r2.reservation_id) < (r.reserved_at, r.reservation_id))::integer + 1
    FROM   reservation r
    WHERE  r.reservation_id = p_reservation_id
      AND  r.reservation_status = 'ACTIVE';
$$;

-- Would a self check-out succeed right now? (same rules the triggers enforce)
CREATE OR REPLACE FUNCTION fn_can_borrow(p_university_id text, p_barcode text)
RETURNS boolean
LANGUAGE plpgsql STABLE AS $$
DECLARE
    v_type    text;
    v_id      integer;
    v_book_id integer;
    v_free    integer;
    v_held    integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id FROM fn_find_borrower(p_university_id);
    v_book_id := fn_book_id_by_barcode(p_barcode);

    SELECT available_quantity INTO v_free FROM book WHERE book_id = v_book_id;
    IF v_free < 1 THEN RETURN false; END IF;

    -- BR6: a student holds one book at a time
    IF v_type = 'Student' AND EXISTS (SELECT 1 FROM loan
                                      WHERE student_id = v_id AND returned_at IS NULL) THEN
        RETURN false;
    END IF;

    -- BR7: at most 5 issues of the same title
    IF fn_issue_count(p_university_id, v_book_id) >= 5 THEN RETURN false; END IF;

    -- free copy promised to someone else's reservation
    SELECT count(*) INTO v_held
    FROM   reservation r
    WHERE  r.book_id = v_book_id
      AND  r.reservation_status = 'ACTIVE'
      AND  r.notified_at IS NOT NULL
      AND  r.expires_at > now()
      AND  NOT ((v_type = 'Student' AND r.student_id = v_id)
             OR (v_type = 'Faculty' AND r.faculty_id = v_id));
    RETURN v_free - v_held >= 1;
END;
$$;
