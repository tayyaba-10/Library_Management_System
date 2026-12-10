-- =====================================================================
-- 09_borrower_extras.sql - two things the borrower web screens need.
-- Safe to run on top of an existing database (no rebuild needed).
-- =====================================================================

-- v_favourites: add book_id at the END (needed to remove a favourite / link to the book)
CREATE OR REPLACE VIEW v_favourites AS
SELECT 'Student' AS borrower_type, s.university_id, s.full_name, b.title, sf.added_at, b.book_id
FROM student_favourite sf
JOIN student s USING (student_id)
JOIN book b USING (book_id)
UNION ALL
SELECT 'Faculty' AS borrower_type, f.university_id, f.full_name, b.title, ff.added_at, b.book_id
FROM faculty_favourite ff
JOIN faculty f USING (faculty_id)
JOIN book b USING (book_id);

-- v_my_reservations: one row per reservation, with the place in the queue
CREATE OR REPLACE VIEW v_my_reservations AS
SELECT COALESCE(s.university_id, f.university_id) AS university_id,
       r.reservation_id,
       b.book_id,
       b.title,
       r.reservation_status,
       r.reserved_at,
       r.expires_at,
       r.notified_at,
       fn_queue_position(r.reservation_id) AS queue_position
FROM   reservation r
JOIN   book b ON b.book_id = r.book_id
LEFT JOIN student s ON s.student_id = r.student_id
LEFT JOIN faculty f ON f.faculty_id = r.faculty_id;

GRANT SELECT ON v_my_reservations, v_favourites TO library_borrower;

-- Reserve from the catalogue: borrowers never see barcodes, so reserve by book_id.
-- Same rules as sp_reserve_book (the reservation triggers do the checking).
CREATE OR REPLACE PROCEDURE sp_reserve_title(p_university_id text, p_book_id integer,
                                             INOUT p_reservation_id integer DEFAULT NULL)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
    v_type text;
    v_id   integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id FROM fn_find_borrower(p_university_id);
    PERFORM 1 FROM book WHERE book_id = p_book_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Book % does not exist', p_book_id; END IF;

    INSERT INTO reservation (book_id, student_id, faculty_id)
    VALUES (p_book_id,
            CASE WHEN v_type = 'Student' THEN v_id END,
            CASE WHEN v_type = 'Faculty' THEN v_id END)
    RETURNING reservation_id INTO p_reservation_id;
END;
$$;
REVOKE ALL ON PROCEDURE sp_reserve_title(text, integer, integer) FROM PUBLIC;
GRANT EXECUTE ON PROCEDURE sp_reserve_title(text, integer, integer) TO library_borrower;