-- =====================================================
-- 99_tests_triggers.sql  -  tests for 04_triggers.sql
-- Run AFTER 01 to 08 (or library_full.sql).
-- Prints PASS / FAIL for each rule (open the "Messages" tab in pgAdmin).
-- Everything is ROLLED BACK at the end, so your data is not changed.
-- =====================================================
BEGIN;

DO $$
DECLARE
    s1 INT; s2 INT; s3 INT; s_busy INT;     -- students
    f1 INT; f2 INT;                          -- faculty
    b_ok INT; b_ok2 INT; b_zero INT;         -- books
    l1 INT; l2 INT; l3 INT;                  -- loans
    a0 INT; a1 INT; d0 INT; d1 INT;          -- stock numbers
    due DATE; iss TIMESTAMP;
    r RECORD;
BEGIN
    -- pick test data from the seed data
    SELECT student_id INTO s_busy FROM loan WHERE returned_at IS NULL AND student_id IS NOT NULL LIMIT 1;
    SELECT student_id INTO s1 FROM student s WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.student_id = s.student_id) ORDER BY 1 LIMIT 1;
    SELECT student_id INTO s2 FROM student s WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.student_id = s.student_id) AND student_id <> s1 ORDER BY 1 LIMIT 1;
    SELECT student_id INTO s3 FROM student s WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.student_id = s.student_id) AND student_id NOT IN (s1, s2) ORDER BY 1 LIMIT 1;
    SELECT faculty_id INTO f1 FROM faculty f WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.faculty_id = f.faculty_id) ORDER BY 1 LIMIT 1;
    SELECT faculty_id INTO f2 FROM faculty f WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.faculty_id = f.faculty_id) AND faculty_id <> f1 ORDER BY 1 LIMIT 1;
    SELECT book_id INTO b_ok  FROM book 
	WHERE available_quantity >= 3 ORDER BY book_id LIMIT 1;
    
	SELECT book_id INTO b_ok2 FROM book 
	WHERE available_quantity >= 3 AND book_id <> b_ok 
	ORDER BY book_id LIMIT 1;
    
	SELECT book_id INTO b_zero FROM book 
	WHERE available_quantity = 0
	ORDER BY book_id LIMIT 1;

    RAISE NOTICE '--- LOAN: issuing ---';

    -- 1. valid student loan: due date +14, stock -1
    SELECT available_quantity INTO a0 FROM book 
	WHERE book_id = b_ok;
    
	INSERT INTO loan (student_id, book_id) VALUES (s1, b_ok) 
	RETURNING loan_id, due_date, issued_at INTO l1, due, iss;
    
	SELECT available_quantity INTO a1 
	FROM book 
	WHERE book_id = b_ok;
	
    IF due = iss::date + 14 AND a1 = a0 - 1 THEN
        RAISE NOTICE 'PASS 1: student loan -> due date +14 days, available % -> %', a0, a1;
    ELSE 
		RAISE NOTICE 'FAIL 1: due=% available % -> %', due, a0, a1; 
	END IF;

    -- 2. same student cannot take a second book (BR6)
    BEGIN
        INSERT INTO loan (student_id, book_id) VALUES (s1, b_ok2);
        RAISE NOTICE 'FAIL 2: student got a second book';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 2: %', SQLERRM; 
	END;

    -- 3. book with no copies cannot be issued
    BEGIN
        INSERT INTO loan (faculty_id, book_id) VALUES (f1, b_zero);
        RAISE NOTICE 'FAIL 3: loan accepted for a book with 0 copies';
    EXCEPTION WHEN OTHERS THEN
		RAISE NOTICE 'PASS 3: %', SQLERRM; 
	END;

    -- 4. faculty loan: due date +25
    INSERT INTO loan (faculty_id, book_id) VALUES (f1, b_ok2) 
	RETURNING loan_id, due_date, issued_at INTO l2, due, iss;
    
	IF due = iss::date + 25 THEN 
	RAISE NOTICE 'PASS 4: faculty loan -> due date +25 days';
    ELSE 
		RAISE NOTICE 'FAIL 4: due=%', due; 
	END IF;

    -- 4b. a student who already holds a book (from seed data) is refused
    BEGIN
        INSERT INTO loan (student_id, book_id) VALUES (s_busy, b_ok);
        	RAISE NOTICE 'FAIL 4b: student who already holds a book got another';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 4b: %', SQLERRM; 
	END;

    -- 4c. a loan cannot be created already returned
    BEGIN
        INSERT INTO loan (student_id, book_id, returned_at) 
		VALUES (s2, b_ok, clock_timestamp());
        	RAISE NOTICE 'FAIL 4c: already-returned loan accepted';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 4c: %', SQLERRM; 
	END;

    RAISE NOTICE '--- LOAN: returning ---';

    -- 5. normal return: stock +1
    SELECT available_quantity INTO a0 
	FROM book 
	WHERE book_id = b_ok;
	
    UPDATE loan
	SET returned_at = clock_timestamp() 
	WHERE loan_id = l1;
	
    SELECT available_quantity INTO a1 
	FROM book WHERE book_id = b_ok;
	
    IF a1 = a0 + 1 THEN 
		RAISE NOTICE 'PASS 5: return -> available % -> %', a0, a1;
    ELSE 
		RAISE NOTICE 'FAIL 5: available % -> %', a0, a1; 
	END IF;

    -- 6. cannot change the return time afterwards
    BEGIN
        UPDATE loan 
		SET returned_at = clock_timestamp() + INTERVAL '1 hour' 
		WHERE loan_id = l1;
        	RAISE NOTICE 'FAIL 6: return time of a returned loan was changed';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 6: %', SQLERRM; 
	END;

    -- 7. damaged return: damaged +1, available unchanged
    INSERT INTO loan (student_id, book_id) VALUES (s1, b_ok)
	RETURNING loan_id INTO l3;
    
	SELECT available_quantity, damaged_quantity INTO a0, d0 
	FROM book 
	WHERE book_id = b_ok;
    
	UPDATE loan 
	SET returned_at = clock_timestamp(), damage_status = 'PENDING' 
	WHERE loan_id = l3;
    
	SELECT available_quantity, damaged_quantity INTO a1, d1 
	FROM book 
	WHERE book_id = b_ok;
    
	IF a1 = a0 AND d1 = d0 + 1 THEN 
		RAISE NOTICE 'PASS 7: damaged return -> damaged % -> %, available unchanged (%)', d0, d1, a1;
    ELSE 
		RAISE NOTICE 'FAIL 7: available % -> %, damaged % -> %', a0, a1, d0, d1; 
	END IF;

    SELECT * INTO r 
	FROM loan 
	WHERE loan_id = l3;
    
	IF r.damage_email_sent_at IS NOT NULL THEN 
		RAISE NOTICE 'PASS 7b: damage_email_sent_at filled automatically';
    ELSE 
		RAISE NOTICE 'FAIL 7b: damage_email_sent_at is empty';
	END IF;

    RAISE NOTICE '--- LOAN: damage status flow ---';

    -- 8. invalid jump PENDING -> POSTED
    BEGIN
        UPDATE loan SET damage_status = 'POSTED' 
		WHERE loan_id = l3;
        	RAISE NOTICE 'FAIL 8: PENDING -> POSTED allowed';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 8: %', SQLERRM;
	END;

    -- 9. valid flow PENDING -> CONFIRMED -> POSTED, timestamps filled
    UPDATE loan 
	SET damage_status= 'CONFIRMED' 
	WHERE loan_id = l3;
	
    UPDATE loan 
	SET damage_status = 'POSTED'    
	WHERE loan_id = l3;
	
    SELECT * INTO r 
	FROM loan 
	WHERE loan_id = l3;
    
	IF r.damage_status = 'POSTED' AND r.damage_confirmed_at IS NOT NULL 
		AND r.damage_posted_at IS NOT NULL THEN
        RAISE NOTICE 'PASS 9: PENDING -> CONFIRMED -> POSTED, timestamps filled automatically';
    ELSE 
		RAISE NOTICE 'FAIL 9: status=% confirmed_at=% posted_at=%', r.damage_status, r.damage_confirmed_at, r.damage_posted_at; END IF;

    -- 10. damage cannot be reported while the book is still out
    BEGIN
        UPDATE loan 
		SET damage_status = 'PENDING' 
		WHERE loan_id = l2;
        	RAISE NOTICE 'FAIL 10: damage reported on a book that is not returned';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 10: %', SQLERRM;
	END;

    RAISE NOTICE '--- LOAN: 5-issue limit (BR7) and re-issue ---';

    -- 11. faculty f2 issues & returns the same title 5 times; the 6th is refused
    FOR i IN 1..5 LOOP
        INSERT INTO loan (faculty_id, book_id) VALUES (f2, b_ok2) 
		RETURNING loan_id INTO l1;
        
		UPDATE loan 
		SET returned_at = clock_timestamp()
		WHERE loan_id = l1;
    END LOOP;
	
    BEGIN
        INSERT INTO loan (faculty_id, book_id) VALUES (f2, b_ok2);
        	RAISE NOTICE 'FAIL 11: 6th issue of the same title accepted';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 11: %', SQLERRM; 
	END;

    -- 12. re-issue after an on-time return works
    INSERT INTO loan (student_id, book_id) VALUES (s2, b_ok) 
	RETURNING loan_id INTO l1;
    
	UPDATE loan SET returned_at = clock_timestamp() 
	WHERE loan_id = l1;
    INSERT INTO loan (student_id, book_id, issue_type) VALUES (s2, b_ok, 'REISSUE');
    	RAISE NOTICE 'PASS 12: re-issue right after an on-time return accepted';

    -- 13. re-issue with no earlier loan is refused
    BEGIN
        INSERT INTO loan (student_id, book_id, issue_type) VALUES (s3, b_ok, 'REISSUE');
        	RAISE NOTICE 'FAIL 13: re-issue with no earlier loan accepted';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 13: %', SQLERRM; 
	END;

    -- 14. re-issue after a LATE return is refused
    INSERT INTO loan (student_id, book_id, issued_at) VALUES (s3, b_ok2, now() - INTERVAL '30 days') 
	RETURNING loan_id INTO l1;
	
    UPDATE loan 
	SET returned_at = clock_timestamp() 
	WHERE loan_id = l1;
    
	BEGIN
        INSERT INTO loan (student_id, book_id, issue_type) VALUES (s3, b_ok2, 'REISSUE');
        	RAISE NOTICE 'FAIL 14: re-issue after a late return accepted';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 14: %', SQLERRM; 
	END;

    RAISE NOTICE '--- RESERVATION ---';

    -- 15. cannot reserve a book that has copies available (BR9)
    BEGIN
        INSERT INTO reservation (faculty_id, book_id) VALUES (f1, b_ok);
        	RAISE NOTICE 'FAIL 15: reserved a book that has copies available';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 15: %', SQLERRM;
	END;

    -- 16. reserving a book with 0 copies works; expires_at = +7 days, starts ACTIVE
    INSERT INTO reservation (faculty_id, book_id) VALUES (f1, b_zero);
    SELECT * INTO r FROM reservation 
	WHERE faculty_id = f1 AND book_id = b_zero AND reservation_status = 'ACTIVE' 
	ORDER BY reservation_id DESC 
	LIMIT 1;
	
    IF r.expires_at = r.reserved_at + INTERVAL '7 days' THEN 
		RAISE NOTICE 'PASS 16: reservation created, status ACTIVE, expires after 7 days';
    ELSE 
		RAISE NOTICE 'FAIL 16: reserved_at=% expires_at=%', r.reserved_at, r.expires_at; 
	END IF;

    -- 17. duplicate ACTIVE reservation refused
    BEGIN
        INSERT INTO reservation (faculty_id, book_id) VALUES (f1, b_zero);
        	RAISE NOTICE 'FAIL 17: duplicate active reservation accepted';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 17: %', SQLERRM; 
	END;

    -- 18. issuing the book to the person who reserved it marks the reservation FULFILLED
    UPDATE book SET available_quantity = 1 
	WHERE book_id = b_zero;
    
	INSERT INTO loan (faculty_id, book_id) VALUES (f1, b_zero);
	
    SELECT * INTO r FROM reservation 
	WHERE reservation_id = 
		(SELECT MAX(reservation_id) FROM reservation
		 WHERE faculty_id = f1 AND book_id = b_zero);
    IF r.reservation_status = 'FULFILLED' THEN 
		RAISE NOTICE 'PASS 18: reservation became FULFILLED when the book was issued';
    ELSE 
		RAISE NOTICE 'FAIL 18: status is %', r.reservation_status; 
	END IF;

    -- 19. a final reservation status cannot change again
    BEGIN
        UPDATE reservation SET reservation_status = 'ACTIVE' 
		WHERE reservation_id = r.reservation_id;
        	RAISE NOTICE 'FAIL 19: FULFILLED reservation went back to ACTIVE';
    EXCEPTION WHEN OTHERS THEN 
		RAISE NOTICE 'PASS 19: %', SQLERRM; 
	END;
END;
$$;

ROLLBACK;

------------  reservation notify -----------------------
BEGIN;

DO $$
DECLARE
    fr INT[];                         -- free students
    s1 INT; s2 INT; s3 INT; s4 INT; s5 INT;
    f1 INT; f2 INT;                   -- free faculty
    bz1 INT; bz2 INT;                 -- books with 0 copies, a borrower, and no waiting reservations
    b_ok INT;
    hold1 INT; hold2 INT;             -- loans to return
    res1 INT; res2 INT; res3 INT; res4 INT; res5 INT;
    l_id INT; n INT;
    rv RECORD; rv2 RECORD; st TEXT;
BEGIN
    SELECT array_agg(student_id) INTO fr 
	FROM (
        SELECT student_id FROM student s
        WHERE NOT EXISTS (SELECT 1 FROM loan l WHERE l.student_id = s.student_id)
        ORDER BY 1 LIMIT 6) x;
    	
	s1 := fr[1]; s2 := fr[2]; s3 := fr[3]; s4 := fr[4]; s5 := fr[5];
	
    SELECT faculty_id INTO f1 FROM faculty f 
	WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.faculty_id = f.faculty_id) 
	ORDER BY 1 LIMIT 1;
	
    SELECT faculty_id INTO f2 FROM 
	faculty f WHERE NOT EXISTS 
		(SELECT 1 FROM loan l WHERE l.faculty_id = f.faculty_id) 
		AND faculty_id <> f1 
		ORDER BY 1 LIMIT 1;

    SELECT book_id INTO bz1 FROM book b
    WHERE available_quantity = 0
      AND EXISTS 
	  	(SELECT 1 FROM loan l 
		  WHERE l.book_id = b.book_id AND l.returned_at IS NULL)
		  
      AND NOT EXISTS 
	  (SELECT 1 FROM reservation r 
	   WHERE r.book_id = b.book_id AND r.reservation_status = 'ACTIVE')
    ORDER BY book_id LIMIT 1;
	
    SELECT book_id INTO bz2 
	FROM book b
    WHERE available_quantity = 0 AND book_id <> bz1
      AND EXISTS (SELECT 1 
	  FROM loan l 
	  WHERE l.book_id = b.book_id AND l.returned_at IS NULL)
      
	  AND NOT EXISTS 
	  (SELECT 1 FROM reservation r 
	   WHERE r.book_id = b.book_id AND r.reservation_status = 'ACTIVE')
    ORDER BY book_id LIMIT 1;
	
    SELECT loan_id INTO hold1 
	FROM loan 
	WHERE book_id = bz1 AND returned_at IS NULL;
	
    SELECT loan_id INTO hold2 
	FROM loan 
	WHERE book_id = bz2 AND returned_at IS NULL;

    RAISE NOTICE '--- notify on return + hold the copy ---';

    -- s1 and s2 both reserve book bz1 (s1 first)
    INSERT INTO reservation (student_id, book_id) VALUES (s1, bz1) 
	RETURNING reservation_id INTO res1;
	
    INSERT INTO reservation (student_id, book_id) VALUES (s2, bz1) 
	RETURNING reservation_id INTO res2;

    -- 1. the copy comes back -> ONLY the first person is notified, window = 3 days
    UPDATE loan SET returned_at = clock_timestamp() 
	WHERE loan_id = hold1;
    
	SELECT * INTO rv  
	FROM reservation 
	WHERE reservation_id = res1;
	
    SELECT * INTO rv2 
	FROM reservation 
	WHERE reservation_id = res2;
    IF rv.notified_at IS NOT NULL AND rv2.notified_at IS NULL
       AND rv.expires_at BETWEEN now() + INTERVAL '2 days 23 hours' 
	   AND now() + INTERVAL '3 days 1 hour' THEN
       	RAISE NOTICE 'PASS 1: first in queue notified, collect-before = +3 days; second not notified';
    ELSE 
		RAISE NOTICE 'FAIL 1: first notified_at=% expires=%, second notified_at=%',
		rv.notified_at, rv.expires_at, rv2.notified_at; 
	END IF;

    -- 2. someone else cannot borrow the held copy
    BEGIN
        INSERT INTO loan (student_id, book_id) VALUES (s3, bz1);
        RAISE NOTICE 'FAIL 2: held copy was lent to someone else';
    EXCEPTION WHEN OTHERS THEN 
	RAISE NOTICE 'PASS 2: %', SQLERRM; 
	END;

    -- 3. the second person in the queue cannot jump the queue either
    BEGIN
        INSERT INTO loan (student_id, book_id) VALUES (s2, bz1);
        RAISE NOTICE 'FAIL 3: second in queue jumped the queue';
    EXCEPTION WHEN OTHERS THEN 
	RAISE NOTICE 'PASS 3: %', SQLERRM; 
	END;

    -- 4. the notified person collects it -> FULFILLED
    INSERT INTO loan (student_id, book_id) 
	VALUES (s1, bz1) RETURNING loan_id INTO l_id;
    SELECT reservation_status INTO st 
	FROM reservation 
	WHERE reservation_id = res1;
    IF st = 'FULFILLED' THEN 
		RAISE NOTICE 'PASS 4: notified person borrowed it -> FULFILLED';
    ELSE 
		RAISE NOTICE 'FAIL 4: status = %', st; 
	END IF;

    RAISE NOTICE '--- not collected in time -> EXPIRED, next person notified ---';

    -- s1 returns it -> the second person (s2) is now notified
    UPDATE loan SET returned_at = clock_timestamp() 
	WHERE loan_id = l_id;
    SELECT * INTO rv 
	FROM reservation 
	WHERE reservation_id = res2;
    IF rv.notified_at IS NOT NULL THEN 
		RAISE NOTICE 'PASS 5: second person notified when the copy came back again';
    ELSE 
		RAISE NOTICE 'FAIL 5: second person not notified'; 
	END IF;

    -- pretend the 3 days passed without s2 collecting
    UPDATE reservation SET reserved_at = now() - INTERVAL '10 days',
                           expires_at = now() - INTERVAL '1 hour'
    WHERE reservation_id = res2;

    -- 6. the lapsed hold no longer blocks other borrowers
    INSERT INTO loan (student_id, book_id) 
	VALUES (s3, bz1) RETURNING loan_id INTO l_id;
    	RAISE NOTICE 'PASS 6: after the collection window passed, the copy could be lent to someone else';

    -- 7. expire_reservations() marks it EXPIRED
    SELECT expire_reservations() INTO n;
    SELECT reservation_status INTO st 
	FROM reservation 
	WHERE reservation_id = res2;
    IF st = 'EXPIRED' AND n >= 1 THEN 
		RAISE NOTICE 'PASS 7: uncollected reservation -> EXPIRED (% expired in total)', n;
    ELSE 
		RAISE NOTICE 'FAIL 7: status = %, expired count = %', st, n; 
	END IF;

    RAISE NOTICE '--- cancel passes the copy on ---';

    -- faculty f1 and f2 reserve book bz2; the copy comes back -> f1 notified
    INSERT INTO reservation (faculty_id, book_id) 
			VALUES (f1, bz2) RETURNING reservation_id INTO res3;
    INSERT INTO reservation (faculty_id, book_id) 
			VALUES (f2, bz2) RETURNING reservation_id INTO res4;
    UPDATE loan 
	SET returned_at = clock_timestamp() 
	WHERE loan_id = hold2;

    -- 8. f1 cancels -> f2 is notified
    UPDATE reservation SET reservation_status = 'CANCELLED' 
	WHERE reservation_id = res3;
    SELECT * INTO rv FROM reservation WHERE reservation_id = res4;
    IF rv.notified_at IS NOT NULL THEN 
		RAISE NOTICE 'PASS 8: after the first person cancelled, the next person was notified';
    ELSE 
		RAISE NOTICE 'FAIL 8: next person not notified'; 
		END IF;

    RAISE NOTICE '--- damaged return does not notify ---';

    -- 9. a damaged copy is not available, so nobody is notified
    SELECT book_id INTO b_ok FROM book WHERE available_quantity >= 3 AND book_id NOT IN (bz1, bz2) ORDER BY book_id LIMIT 1;
    INSERT INTO loan (student_id, book_id) VALUES (s4, b_ok) RETURNING loan_id INTO l_id;
    UPDATE book SET available_quantity = 0 WHERE book_id = b_ok;     -- simulate "no copies left"
    INSERT INTO reservation (student_id, book_id) VALUES (s5, b_ok) RETURNING reservation_id INTO res5;
    UPDATE loan SET returned_at = clock_timestamp(), damage_status = 'PENDING' WHERE loan_id = l_id;
    SELECT * INTO rv FROM reservation WHERE reservation_id = res5;
    IF rv.notified_at IS NULL THEN RAISE NOTICE 'PASS 9: damaged return -> waiting person NOT notified';
    ELSE RAISE NOTICE 'FAIL 9: notified about a damaged copy'; END IF;

    -- 10. the view the application reads
    SELECT COUNT(*) INTO n FROM v_reservation_notifications WHERE reservation_id = res4;
    IF n = 1 THEN RAISE NOTICE 'PASS 10: v_reservation_notifications lists the notified person';
    ELSE RAISE NOTICE 'FAIL 10: notified person missing from the view'; END IF;
END;
$$;

ROLLBACK;