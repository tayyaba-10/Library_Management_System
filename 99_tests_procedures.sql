----------------------* TEST PROCEDURE *--------------------
-- Run in pgAdmin's Query Tool, then read the Messages tab for PASS / FAIL.
-- Everything is wrapped in BEGIN ... ROLLBACK, so the seed data is untouched.
-- Run as the owner (not as a library_* role).

BEGIN;

CREATE FUNCTION pg_temp.t_check(p_name text, p_ok boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
    RAISE NOTICE '% : %', CASE WHEN p_ok THEN 'PASS' ELSE 'FAIL' END, p_name;
END;
$$;

-- Picks the n-th student with no open loan (n = 0, 1, 2 ...) so tests do not collide.
CREATE FUNCTION pg_temp.pick_student(n integer) RETURNS text
LANGUAGE sql AS $$
    SELECT s.university_id::text FROM student s
    WHERE NOT EXISTS (SELECT 1 FROM loan l WHERE l.student_id = s.student_id AND l.returned_at IS NULL)
      AND NOT EXISTS (SELECT 1 FROM reservation r WHERE r.student_id = s.student_id
                      AND r.reservation_status = 'ACTIVE')
    ORDER BY s.student_id OFFSET n LIMIT 1;
$$;

-- Picks the n-th book that has a free copy and nobody waiting for it.
CREATE FUNCTION pg_temp.pick_book(n integer) RETURNS text
LANGUAGE sql AS $$
    SELECT b.barcode::text FROM book b
    WHERE b.available_quantity > 1
      AND NOT EXISTS (SELECT 1 FROM reservation r WHERE r.book_id = b.book_id
                      AND r.reservation_status = 'ACTIVE')
    ORDER BY b.book_id OFFSET n LIMIT 1;
$$;

-- ---- T1-T3: issue, student one-book rule, return --------------------------
DO $$
DECLARE
    u   text := pg_temp.pick_student(0);
    b1  text := pg_temp.pick_book(0);
    b2  text := pg_temp.pick_book(1);
    bid integer := fn_book_id_by_barcode(pg_temp.pick_book(0));
    before_avail integer;
    v_loan integer;
    v_fee  numeric;
    blocked boolean := false;
BEGIN
    SELECT available_quantity INTO before_avail FROM book WHERE book_id = bid;

    CALL sp_issue_book(u, b1, v_loan);
    PERFORM pg_temp.t_check('T1 issue creates loan', v_loan IS NOT NULL);
    PERFORM pg_temp.t_check('T1 available copies drop by 1',
        (SELECT available_quantity FROM book WHERE book_id = bid) = before_avail - 1);
    PERFORM pg_temp.t_check('T1 student due date is +14 days',
        (SELECT due_date::date - issued_at::date FROM loan WHERE loan_id = v_loan) = 14);

    BEGIN
        CALL sp_issue_book(u, b2, v_loan);
    EXCEPTION WHEN OTHERS THEN blocked := true;
    END;
    PERFORM pg_temp.t_check('T2 student cannot hold a second book', blocked);

    SELECT l.loan_id INTO v_loan FROM loan l
    WHERE l.book_id = bid AND l.returned_at IS NULL
      AND l.student_id = (SELECT student_id FROM student WHERE university_id::text = u);
    CALL sp_checkin_by_barcode(u, b1, v_fee);
    PERFORM pg_temp.t_check('T3 return restores available copies',
        (SELECT available_quantity FROM book WHERE book_id = bid) = before_avail);
    PERFORM pg_temp.t_check('T3 on-time return has no late fee', v_fee = 0);
END $$;

-- ---- T4: damaged return and the damage workflow ----------------------------
DO $$
DECLARE
    u   text := pg_temp.pick_student(1);
    b   text := pg_temp.pick_book(2);
    bid integer := fn_book_id_by_barcode(pg_temp.pick_book(2));
    v_dmg_before integer;
    v_loan integer;
    v_fee  numeric;
BEGIN
    SELECT damaged_quantity INTO v_dmg_before FROM book WHERE book_id = bid;
    CALL sp_issue_book(u, b, v_loan);
    CALL sp_return_book(v_loan, true, v_fee);

    PERFORM pg_temp.t_check('T4 damage status PENDING',
        (SELECT damage_status FROM loan WHERE loan_id = v_loan) = 'PENDING');
    PERFORM pg_temp.t_check('T4 damaged copy counted',
        (SELECT damaged_quantity FROM book WHERE book_id = bid) = v_dmg_before + 1);

    CALL sp_confirm_damage(v_loan);
    PERFORM pg_temp.t_check('T4 confirmed charge equals book price',
        fn_damage_charge(v_loan) = (SELECT price FROM book WHERE book_id = bid));
    CALL sp_post_damage_charge(v_loan);
    PERFORM pg_temp.t_check('T4 charge POSTED',
        (SELECT damage_status FROM loan WHERE loan_id = v_loan) = 'POSTED');

    CALL sp_repair_book(bid, 1);
    PERFORM pg_temp.t_check('T4 repair moves copy back',
        (SELECT damaged_quantity FROM book WHERE book_id = bid) = v_dmg_before);
END $$;

-- ---- T5: re-issue ----------------------------------------------------------
DO $$
DECLARE
    u   text := pg_temp.pick_student(2);
    b   text := pg_temp.pick_book(3);
    v_loan integer;
    v_new  integer;
BEGIN
    CALL sp_issue_book(u, b, v_loan);
    CALL sp_reissue_loan(v_loan, v_new);
    PERFORM pg_temp.t_check('T5 re-issue makes a REISSUE loan',
        (SELECT issue_type FROM loan WHERE loan_id = v_new) = 'REISSUE');
    PERFORM pg_temp.t_check('T5 old loan is closed',
        (SELECT returned_at FROM loan WHERE loan_id = v_loan) IS NOT NULL);
END $$;

-- ---- T6-T7: reservations ---------------------------------------------------
DO $$
DECLARE
    v_bar  text;
    v_bid  integer;
    u      text;
    v_res  integer;
    blocked boolean := false;
BEGIN
    -- a title with no free copy, and a student who is not already involved with it
    SELECT b.barcode::text, b.book_id INTO v_bar, v_bid
    FROM book b WHERE b.available_quantity = 0 ORDER BY b.book_id LIMIT 1;

    IF v_bar IS NULL THEN
        RAISE NOTICE 'SKIP : T6 no unavailable book in seed data';
    ELSE
        SELECT s.university_id::text INTO u FROM student s
        WHERE NOT EXISTS (SELECT 1 FROM loan l WHERE l.student_id = s.student_id
                          AND l.book_id = v_bid AND l.returned_at IS NULL)
          AND NOT EXISTS (SELECT 1 FROM reservation r WHERE r.student_id = s.student_id
                          AND r.book_id = v_bid AND r.reservation_status = 'ACTIVE')
        ORDER BY s.student_id LIMIT 1;

        CALL sp_reserve_book(u, v_bar, v_res);
        PERFORM pg_temp.t_check('T6 reservation is ACTIVE',
            (SELECT reservation_status FROM reservation WHERE reservation_id = v_res) = 'ACTIVE');
        PERFORM pg_temp.t_check('T6 queue position is at least 1', fn_queue_position(v_res) >= 1);

        CALL sp_cancel_reservation(v_res, u);
        PERFORM pg_temp.t_check('T6 cancel works',
            (SELECT reservation_status FROM reservation WHERE reservation_id = v_res) = 'CANCELLED');
    END IF;

    -- T7: cannot reserve a book that has a free copy
    BEGIN
        CALL sp_reserve_book(pg_temp.pick_student(0), pg_temp.pick_book(0), v_res);
    EXCEPTION WHEN OTHERS THEN blocked := true;
    END;
    PERFORM pg_temp.t_check('T7 cannot reserve an available book', blocked);
END $$;

-- ---- T8: login ---------------------------------------------------------------
DO $$
DECLARE
    u text := pg_temp.pick_student(0);
BEGIN
    PERFORM pg_temp.t_check('T8 correct password logs in',
        (SELECT count(*) FROM fn_login(u, 'Password@123')) = 1);
    PERFORM pg_temp.t_check('T8 wrong password is rejected',
        (SELECT count(*) FROM fn_login(u, 'wrong-password')) = 0);
END $$;

-- ---- T9: librarian adds a book and more copies --------------------------------
DO $$
DECLARE
    v_lib  integer := (SELECT min(librarian_id) FROM librarian);
    v_book integer;
BEGIN
    CALL sp_add_book(v_lib, '9990000000017', '9990000000017', 'Test Book', '005.133', 'T35',
                     2026, 1500, 2, ARRAY['Test Author One', 'Test Author Two'], NULL, NULL, v_book);
    PERFORM pg_temp.t_check('T9 book created with 2 authors',
        (SELECT count(*) FROM book_author WHERE book_id = v_book) = 2);
    PERFORM pg_temp.t_check('T9 available = quantity = 2',
        (SELECT available_quantity = 2 AND quantity = 2 FROM book WHERE book_id = v_book));

    CALL sp_add_copies(v_book, 3);
    PERFORM pg_temp.t_check('T9 add copies updates both counts',
        (SELECT available_quantity = 5 AND quantity = 5 FROM book WHERE book_id = v_book));
END $$;

ROLLBACK;