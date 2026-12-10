-- Procedures = every action that changes data. Call with CALL.
-- Each CALL is one atomic unit: if a trigger rejects any step, the whole
-- call rolls back (e.g. a re-issue that is blocked by a reservation hold
-- also undoes its return).
--
-- INOUT parameters are passed as NULL and come back filled:
--     CALL sp_issue_book('1001', '9781234567890', NULL);

-- ---------------------------------------------------------------------
-- Circulation
-- ---------------------------------------------------------------------

-- Self check-out by scanning a barcode (BR5). Triggers do the real checks and
-- set due_date, available_quantity and fulfil any reservation.
CREATE OR REPLACE PROCEDURE sp_issue_book(p_university_id text,
                                          p_barcode text,
                                          INOUT p_loan_id integer DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    v_type text;
    v_id integer;
    v_book_id integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id 
	FROM fn_find_borrower(p_university_id);
    v_book_id := fn_book_id_by_barcode(p_barcode);

    -- serialise concurrent scans of the same title
    PERFORM 1 FROM book 
	WHERE book_id = v_book_id FOR UPDATE;

    INSERT INTO loan (book_id, student_id, faculty_id, issue_type)
    VALUES (v_book_id,
            CASE WHEN v_type = 'Student' THEN v_id END,
            CASE WHEN v_type = 'Faculty' THEN v_id END,
            'NEW')
    RETURNING loan_id INTO p_loan_id;
END;
$$;

-- Return a loan. The librarian sets p_damaged = true when the book comes back
-- damaged (damage is only ever reported at the moment of return).
-- p_late_fee comes back as the Rs 100/day fee for this return.
CREATE OR REPLACE PROCEDURE sp_return_book(
		p_loan_id integer,
        p_damaged boolean DEFAULT false,
        INOUT p_late_fee numeric DEFAULT NULL) --inout is for both input and output
		
LANGUAGE plpgsql AS $$
DECLARE
    v_loan loan%ROWTYPE;
BEGIN
    SELECT * INTO v_loan FROM loan WHERE loan_id = p_loan_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan % does not exist', p_loan_id;
    END IF;
    IF v_loan.returned_at IS NOT NULL THEN
        RAISE EXCEPTION 'Loan % was already returned', p_loan_id;
    END IF;

    UPDATE loan
    SET    returned_at   = now(),
           damage_status = CASE WHEN p_damaged 
		   THEN 'PENDING' ELSE damage_status END
    WHERE  loan_id = p_loan_id;

    p_late_fee := fn_late_fee(v_loan.due_date, now());
END;
$$;

-- Self check-in: the borrower scans the barcode, we find their open loan.
CREATE OR REPLACE PROCEDURE sp_checkin_by_barcode(
		p_university_id text,
        p_barcode text,
        INOUT p_late_fee numeric DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    v_type text;
    v_id integer;
    v_book_id integer;
    v_loan_id integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id 
	FROM fn_find_borrower(p_university_id);
    v_book_id := fn_book_id_by_barcode(p_barcode);

    SELECT loan_id INTO v_loan_id
    FROM  loan
    WHERE book_id = v_book_id
      AND returned_at IS NULL
      AND ((v_type = 'Student' AND student_id = v_id)
         OR (v_type = 'Faculty' AND faculty_id = v_id))
    ORDER  BY issued_at DESC
    LIMIT  1;

    IF v_loan_id IS NULL THEN
        RAISE EXCEPTION 'No open loan of this book for university ID %', p_university_id;
    END IF;

    CALL sp_return_book(v_loan_id, false, p_late_fee);
END;
$$;

-- Re-issue (BR7, BR8). Modelled as: return the old loan, then insert a new
-- REISSUE loan. Triggers refuse it when the return is late, the 5-issue limit
-- is reached, or another borrower's reservation holds the copy.
CREATE OR REPLACE PROCEDURE sp_reissue_loan(
		p_loan_id integer,
        INOUT p_new_loan_id integer DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    v_old loan%ROWTYPE;   --composite variable
BEGIN
    SELECT * INTO v_old FROM loan WHERE loan_id = p_loan_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan % does not exist', p_loan_id;
    END IF;

    PERFORM 1 FROM book WHERE book_id = v_old.book_id FOR UPDATE;

    IF v_old.returned_at IS NULL THEN
        IF CURRENT_DATE > v_old.due_date THEN
            RAISE EXCEPTION 'Loan % is overdue (Rs % so far): return it instead; re-issue is only allowed before the due date',
                            p_loan_id, fn_late_fee(v_old.due_date, now());
        END IF;
        UPDATE loan SET returned_at = now() 
		WHERE loan_id = p_loan_id;
    END IF;

    INSERT INTO loan (book_id, student_id, faculty_id, issue_type)
    VALUES (v_old.book_id, v_old.student_id, v_old.faculty_id, 'REISSUE')
    RETURNING loan_id INTO p_new_loan_id;
END;
$$;

-- ---------------------------------------------------------------------
-- Reservations
-- ---------------------------------------------------------------------

CREATE OR REPLACE PROCEDURE sp_reserve_book(p_university_id text,
                                            p_barcode text,
                                            INOUT p_reservation_id integer DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    v_type text;
    v_id integer;
    v_book_id integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id 
	FROM fn_find_borrower(p_university_id);
    v_book_id := fn_book_id_by_barcode(p_barcode);

    PERFORM 1 FROM book 
	WHERE book_id = v_book_id FOR UPDATE;

    INSERT INTO reservation (book_id, student_id, faculty_id)
    VALUES (v_book_id,
            CASE WHEN v_type = 'Student' THEN v_id END,
            CASE WHEN v_type = 'Faculty' THEN v_id END)
    RETURNING reservation_id INTO p_reservation_id;
END;
$$;

-- If p_university_id is given, the reservation must belong to that person.
CREATE OR REPLACE PROCEDURE sp_cancel_reservation(
		p_reservation_id integer,
        p_university_id  text DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    v_res reservation%ROWTYPE;
    v_type text;
    v_id integer;
BEGIN
    SELECT * INTO v_res FROM reservation 
	WHERE reservation_id = p_reservation_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Reservation % does not exist', p_reservation_id;
    END IF;

    IF p_university_id IS NOT NULL THEN
        SELECT borrower_type, borrower_id INTO v_type, v_id FROM fn_find_borrower(p_university_id);
        IF NOT ((v_type = 'Student' AND v_res.student_id = v_id)
             OR (v_type = 'Faculty' AND v_res.faculty_id = v_id)) THEN
            RAISE EXCEPTION 'Reservation % does not belong to %', p_reservation_id, p_university_id;
        END IF;
    END IF;

    -- reservation_before_update blocks final statuses;
    -- reservation_after_cancel passes a notified copy to the next person.
    UPDATE reservation SET reservation_status = 'CANCELLED'
    WHERE  reservation_id = p_reservation_id;
END;
$$;

-- ---------------------------------------------------------------------
-- Damage workflow (BR10, BR11): PENDING -> CONFIRMED / DISPUTED -> POSTED
-- ---------------------------------------------------------------------

CREATE OR REPLACE PROCEDURE sp_confirm_damage(p_loan_id integer)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE loan SET damage_status = 'CONFIRMED'
    WHERE  loan_id = p_loan_id AND damage_status = 'PENDING';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan % has no PENDING damage to confirm', p_loan_id;
    END IF;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_dispute_damage(p_loan_id integer)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE loan SET damage_status = 'DISPUTED'
    WHERE  loan_id = p_loan_id AND damage_status = 'PENDING';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan % has no PENDING damage to dispute', p_loan_id;
    END IF;
END;
$$;

-- Librarian reviews a dispute. Upheld -> charge stands (CONFIRMED).
-- Rejected -> damage cleared (NONE) and the copy goes back to available.
-- NOTE: the NONE branch depends on loan_before_update allowing DISPUTED -> NONE.
-- If your trigger forbids it, either allow that step there or drop this branch.

CREATE OR REPLACE PROCEDURE sp_resolve_dispute(p_loan_id integer, p_uphold boolean)
LANGUAGE plpgsql AS $$
DECLARE
    v_book_id integer;
BEGIN
    SELECT book_id INTO v_book_id
    FROM   loan WHERE loan_id = p_loan_id AND damage_status = 'DISPUTED' FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan % has no DISPUTED damage', p_loan_id;
    END IF;

    IF p_uphold THEN
        UPDATE loan SET damage_status = 'CONFIRMED' WHERE loan_id = p_loan_id;
    ELSE
        UPDATE loan SET damage_status = 'NONE' WHERE loan_id = p_loan_id;
        UPDATE book
        SET    damaged_quantity   = damaged_quantity - 1,
               available_quantity = available_quantity + 1
        WHERE  book_id = v_book_id;
        PERFORM notify_next_reservation(v_book_id);
    END IF;
END;
$$;

-- Price goes to the borrower's ledger once confirmed.
CREATE OR REPLACE PROCEDURE sp_post_damage_charge(p_loan_id integer)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE loan SET damage_status = 'POSTED'
    WHERE  loan_id = p_loan_id AND damage_status = 'CONFIRMED';
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Loan % has no CONFIRMED damage to post', p_loan_id;
    END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- Librarian: repair / replace damaged copies
-- ---------------------------------------------------------------------

CREATE OR REPLACE PROCEDURE sp_repair_book(p_book_id integer, p_copies integer DEFAULT 1)
LANGUAGE plpgsql AS $$
DECLARE
    v_damaged integer;
    i         integer;
BEGIN
    IF p_copies < 1 THEN
        RAISE EXCEPTION 'p_copies must be at least 1';
    END IF;

    SELECT damaged_quantity INTO v_damaged FROM book WHERE book_id = p_book_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'Book % does not exist', p_book_id;
    END IF;
    IF v_damaged < p_copies THEN
        RAISE EXCEPTION 'Book % has only % damaged copies', p_book_id, v_damaged;
    END IF;

    UPDATE book
    SET    damaged_quantity   = damaged_quantity - p_copies,
           available_quantity = available_quantity + p_copies
    WHERE  book_id = p_book_id;

    -- each repaired copy can go to the next waiting reservation
    FOR i IN 1..p_copies LOOP
        PERFORM notify_next_reservation(p_book_id);
    END LOOP;
END;
$$;

-- ---------------------------------------------------------------------
-- Scheduled job (call from the app, cron or pg_cron)
-- ---------------------------------------------------------------------

CREATE OR REPLACE PROCEDURE sp_run_maintenance()
LANGUAGE plpgsql AS $$
BEGIN
    PERFORM expire_reservations();
END;
$$;