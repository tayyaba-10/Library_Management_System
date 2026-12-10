-- =====================================================================
-- 07_app_procedures.sql  (run after 06_procedures.sql)
-- Login, admin user management, librarian book management, favourites.
-- Assumes text-compatible columns (varchar/text) for university_id, isbn13,
-- barcode. If any of them is numeric in your schema, add ::bigint casts.
-- =====================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ---------------------------------------------------------------------
-- One-time: make every stored password a bcrypt hash.
-- Seed passwords are all 'Password@123'. Skips rows that are already bcrypt.
-- ---------------------------------------------------------------------
UPDATE student   SET password_hash = crypt('Password@123', gen_salt('bf')) WHERE password_hash NOT LIKE '$2%';
UPDATE faculty   SET password_hash = crypt('Password@123', gen_salt('bf')) WHERE password_hash NOT LIKE '$2%';
UPDATE librarian SET password_hash = crypt('Password@123', gen_salt('bf')) WHERE password_hash NOT LIKE '$2%';
UPDATE admin     SET password_hash = crypt('Password@123', gen_salt('bf')) WHERE password_hash NOT LIKE '$2%';

-- ---------------------------------------------------------------------
-- Login. Identifier = university_id (student/faculty), staff_id (librarian)
-- or username (admin). Returns one row, or no rows if the login is wrong.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION fn_login(p_identifier text, p_password text)
RETURNS TABLE (role text, user_id integer, full_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
    RETURN QUERY SELECT 'Student'::text, s.student_id, s.full_name::text
                 FROM student s
                 WHERE s.university_id::text = p_identifier
                   AND s.password_hash = crypt(p_password, s.password_hash);
    IF FOUND THEN RETURN; END IF;

    RETURN QUERY SELECT 'Faculty'::text, f.faculty_id, f.full_name::text
                 FROM faculty f
                 WHERE f.university_id::text = p_identifier
                   AND f.password_hash = crypt(p_password, f.password_hash);
    IF FOUND THEN RETURN; END IF;

    RETURN QUERY SELECT 'Librarian'::text, l.librarian_id, l.full_name::text
                 FROM librarian l
                 WHERE l.staff_id::text = p_identifier
                   AND l.password_hash = crypt(p_password, l.password_hash);
    IF FOUND THEN RETURN; END IF;

    RETURN QUERY SELECT 'Admin'::text, a.admin_id, a.full_name::text
                 FROM admin a
                 WHERE a.username::text = p_identifier
                   AND a.password_hash = crypt(p_password, a.password_hash);
END;
$$;

-- ---------------------------------------------------------------------
-- Admin: create / update users (BR1)
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_add_student(p_admin_id integer, p_university_id text,
                                           p_full_name text, p_email text,
                                           p_password text, p_department text,
                                           INOUT p_student_id integer DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    IF length(p_password) < 8 THEN
        RAISE EXCEPTION 'Password must be at least 8 characters';
    END IF;
    INSERT INTO student (university_id, full_name, email, password_hash, department, added_by)
    VALUES (p_university_id, p_full_name, p_email,
            crypt(p_password, gen_salt('bf')), p_department, p_admin_id)
    RETURNING student_id INTO p_student_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_add_faculty(p_admin_id integer, p_university_id text,
                                           p_full_name text, p_email text,
                                           p_password text, p_department text,
                                           INOUT p_faculty_id integer DEFAULT NULL)
LANGUAGE plpgsql AS $$
BEGIN
    IF length(p_password) < 8 THEN
        RAISE EXCEPTION 'Password must be at least 8 characters';
    END IF;
    INSERT INTO faculty (university_id, full_name, email, password_hash, department, added_by)
    VALUES (p_university_id, p_full_name, p_email,
            crypt(p_password, gen_salt('bf')), p_department, p_admin_id)
    RETURNING faculty_id INTO p_faculty_id;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_update_student(p_student_id integer, p_full_name text,
                                              p_email text, p_department text)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE student SET full_name = p_full_name, email = p_email, department = p_department
    WHERE  student_id = p_student_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Student % does not exist', p_student_id; END IF;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_update_faculty(p_faculty_id integer, p_full_name text,
                                              p_email text, p_department text)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE faculty SET full_name = p_full_name, email = p_email, department = p_department
    WHERE  faculty_id = p_faculty_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Faculty % does not exist', p_faculty_id; END IF;
END;
$$;

-- p_role: 'Student' | 'Faculty' | 'Librarian' | 'Admin'
CREATE OR REPLACE PROCEDURE sp_set_password(p_role text, p_user_id integer, p_new_password text)
LANGUAGE plpgsql AS $$
DECLARE
    v_hash text := crypt(p_new_password, gen_salt('bf'));
BEGIN
    IF length(p_new_password) < 8 THEN
        RAISE EXCEPTION 'Password must be at least 8 characters';
    END IF;

    CASE upper(p_role)
        WHEN 'STUDENT'   THEN UPDATE student   SET password_hash = v_hash WHERE student_id   = p_user_id;
        WHEN 'FACULTY'   THEN UPDATE faculty   SET password_hash = v_hash WHERE faculty_id   = p_user_id;
        WHEN 'LIBRARIAN' THEN UPDATE librarian SET password_hash = v_hash WHERE librarian_id = p_user_id;
        WHEN 'ADMIN'     THEN UPDATE admin     SET password_hash = v_hash WHERE admin_id     = p_user_id;
        ELSE RAISE EXCEPTION 'Unknown role %', p_role;
    END CASE;
    IF NOT FOUND THEN RAISE EXCEPTION '% % does not exist', p_role, p_user_id; END IF;
END;
$$;

-- ---------------------------------------------------------------------
-- Librarian: add / update books and copies (BR3, BR4)
-- p_authors = {'Author One','Author Two'}; first = author_order 1.
-- Existing authors are reused by name; new ones are created.
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_add_book(p_librarian_id integer, p_isbn13 text, p_barcode text,
                                        p_title text, p_ddc_number text, p_author_mark text,
                                        p_publication_year integer, p_price numeric,
                                        p_quantity integer, p_authors text[],
                                        p_subtitle text DEFAULT NULL,
                                        p_publisher text DEFAULT NULL,
                                        INOUT p_book_id integer DEFAULT NULL)
LANGUAGE plpgsql AS $$
DECLARE
    v_aid integer;
    i     integer;
BEGIN
    IF p_quantity < 1 THEN
        RAISE EXCEPTION 'Quantity must be at least 1';
    END IF;
    IF COALESCE(array_length(p_authors, 1), 0) = 0 THEN
        RAISE EXCEPTION 'A book needs at least one author';
    END IF;

    INSERT INTO book (isbn13, barcode, title, subtitle, ddc_number, author_mark,
                      publication_year, publisher, price,
                      quantity, available_quantity, damaged_quantity, added_by)
    VALUES (p_isbn13, p_barcode, p_title, p_subtitle, p_ddc_number, p_author_mark,
            p_publication_year, p_publisher, p_price,
            p_quantity, p_quantity, 0, p_librarian_id)
    RETURNING book_id INTO p_book_id;

    FOR i IN 1..array_length(p_authors, 1) LOOP
        v_aid := NULL;
        SELECT author_id INTO v_aid FROM author WHERE author_name = p_authors[i] LIMIT 1;
        IF v_aid IS NULL THEN
            INSERT INTO author (author_name) VALUES (p_authors[i]) RETURNING author_id INTO v_aid;
        END IF;
        INSERT INTO book_author (book_id, author_id, author_order)
        VALUES (p_book_id, v_aid, i)
        ON CONFLICT DO NOTHING;
    END LOOP;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_update_book(p_book_id integer, p_title text,
                                           p_subtitle text, p_publisher text, p_price numeric)
LANGUAGE plpgsql AS $$
BEGIN
    UPDATE book
    SET    title = p_title, subtitle = p_subtitle, publisher = p_publisher, price = p_price
    WHERE  book_id = p_book_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Book % does not exist', p_book_id; END IF;
END;
$$;

-- New physical copies of an existing title; waiting reservations are notified.
CREATE OR REPLACE PROCEDURE sp_add_copies(p_book_id integer, p_copies integer)
LANGUAGE plpgsql AS $$
DECLARE
    i integer;
BEGIN
    IF p_copies < 1 THEN RAISE EXCEPTION 'p_copies must be at least 1'; END IF;

    UPDATE book
    SET    quantity           = quantity + p_copies,
           available_quantity = available_quantity + p_copies
    WHERE  book_id = p_book_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Book % does not exist', p_book_id; END IF;

    FOR i IN 1..p_copies LOOP
        PERFORM notify_next_reservation(p_book_id);
    END LOOP;
END;
$$;

-- ---------------------------------------------------------------------
-- Favourites (BR12)
-- ---------------------------------------------------------------------
CREATE OR REPLACE PROCEDURE sp_add_favourite(p_university_id text, p_book_id integer)
LANGUAGE plpgsql AS $$
DECLARE
    v_type text;
    v_id   integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id FROM fn_find_borrower(p_university_id);
    IF v_type = 'Student' THEN
        INSERT INTO student_favourite (student_id, book_id) VALUES (v_id, p_book_id)
        ON CONFLICT DO NOTHING;
    ELSE
        INSERT INTO faculty_favourite (faculty_id, book_id) VALUES (v_id, p_book_id)
        ON CONFLICT DO NOTHING;
    END IF;
END;
$$;

CREATE OR REPLACE PROCEDURE sp_remove_favourite(p_university_id text, p_book_id integer)
LANGUAGE plpgsql AS $$
DECLARE
    v_type text;
    v_id   integer;
BEGIN
    SELECT borrower_type, borrower_id INTO v_type, v_id FROM fn_find_borrower(p_university_id);
    IF v_type = 'Student' THEN
        DELETE FROM student_favourite WHERE student_id = v_id AND book_id = p_book_id;
    ELSE
        DELETE FROM faculty_favourite WHERE faculty_id = v_id AND book_id = p_book_id;
    END IF;
END;
$$;