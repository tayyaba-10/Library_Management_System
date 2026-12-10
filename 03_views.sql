-------------* VIEWS *---------------

----------01 - books with all it's authors ------------
CREATE OR REPLACE VIEW v_book_authors AS
SELECT  b.book_id,
        b.title,
        STRING_AGG(a.author_name, ', ' ORDER BY ba.author_order) AS authors
FROM    book b
JOIN    book_author ba ON ba.book_id   = b.book_id
JOIN    author a       ON a.author_id  = ba.author_id
GROUP BY b.book_id, b.title;

-------- 02 - borrower with thier book -----
CREATE OR REPLACE VIEW v_current_borrowers AS
SELECT 'Student' AS borrower_type,
	s.university_id,
	s.full_name,
	s.department,
	b.title,
	l.issued_at,
	l.due_date
FROM loan l
JOIN student s USING (student_id)
JOIN book b USING (book_id)
WHERE l.returned_at IS NULL

UNION ALL
SELECT 'Faculty' AS borrower_type,
	f.university_id,
	f.full_name,
	f.department,
	b.title,
	l.issued_at,
	l.due_date
FROM loan l
JOIN faculty f USING (faculty_id)
JOIN book b USING (book_id)
WHERE l.returned_at IS NULL;

-------- 03 - pending damage Loans ---------
CREATE OR REPLACE VIEW v_pending_damage_loans AS
SELECT  l.loan_id,
		l.damage_status,
		COALESCE(s.full_name, f.full_name) AS borrower_name,
		COALESCE(s.email, f.email) AS borrower_email,
		l.returned_at,
		l.damage_email_sent_at,
		b.title
FROM loan l
JOIN book b ON b.book_id = l.book_id
LEFT JOIN student s ON s.student_id = l.student_id
LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
WHERE l.damage_status IN ('PENDING', 'DISPUTED');

-------- 04 - BOOk 0 copies available + active reservations ---------
CREATE OR REPLACE VIEW v_unavailable_books AS
SELECT  b.book_id,
        b.title,
        b.quantity,
        b.damaged_quantity,
        COUNT(r.reservation_id) AS active_reservations
FROM book b
LEFT JOIN reservation r ON r.book_id = b.book_id
                       AND r.reservation_status = 'ACTIVE'
WHERE b.available_quantity = 0
GROUP BY b.book_id, b.title, b.quantity, b.damaged_quantity;

------- 05 - Currently OVER due Loans --------
CREATE OR REPLACE VIEW v_overdue_loans AS
SELECT  l.loan_id,
		CASE WHEN l.student_id IS NOT NULL THEN 'Student' 
		ELSE 'Faculty' END AS borrower_type,
		COALESCE(s.full_name, f.full_name) AS borrower_name,
		COALESCE(s.email, f.email) AS borrower_email,
		b.title,
		l.due_date,
		CURRENT_DATE - l.due_date  AS days_overdue,
        (CURRENT_DATE - l.due_date) * 100  AS late_fee_so_far
FROM loan l
JOIN book b ON b.book_id = l.book_id
LEFT JOIN student s ON s.student_id = l.student_id
LEFT JOIN faculty f ON f.faculty_id = l.faculty_id
WHERE l.returned_at IS NULL AND l.due_date < current_date;

------- 06 - Call number --------
CREATE OR REPLACE VIEW v_book_call_number AS
SELECT  book_id,
        title,
        ddc_number || ' ' || author_mark || ' ' || publication_year AS call_number
FROM    book;

----- 07 - Calculate late fee ---------------
CREATE OR REPLACE VIEW v_loan_late_fee AS
SELECT  l.loan_id,
        l.student_id,
        l.faculty_id,
        l.book_id,
        l.issued_at,
        l.due_date,
        l.returned_at,
        l.issue_type,
        GREATEST(0, COALESCE(l.returned_at::date, CURRENT_DATE) - l.due_date) AS days_late,
        GREATEST(0, COALESCE(l.returned_at::date, CURRENT_DATE) - l.due_date) * 100 AS late_fee
FROM    loan l;
-------- 08 - loan details -----------


-------- 09 - view my loans ------------
CREATE OR REPLACE VIEW v_my_loans AS
SELECT  CASE WHEN l.student_id IS NOT NULL THEN 'Student' 
					ELSE 'Faculty' END AS borrower_type,
        COALESCE(s.university_id, f.university_id) AS university_id,
        COALESCE(s.full_name,     f.full_name)     AS full_name,
        l.loan_id,
        b.title,
        l.issued_at,
        l.due_date,
        l.returned_at,
        l.issue_type,
        l.damage_status,
        fee.days_late,
        fee.late_fee
FROM    loan l
JOIN    book b             ON b.book_id  = l.book_id
JOIN    v_loan_late_fee fee ON fee.loan_id = l.loan_id
LEFT JOIN student s        ON s.student_id = l.student_id
LEFT JOIN faculty f        ON f.faculty_id = l.faculty_id;

--------- 10 - Librarian Catalogue --------
--writing all attributes so to not include the passwords in the librarian view
CREATE OR REPLACE VIEW v_librarian_catalogue AS
SELECT  b.book_id,
		b.isbn13,
        b.barcode,
        b.title,
        va.authors,
        b.publisher,
        b.publication_year,
        c.call_number,
        b.price,
        b.quantity,
        b.available_quantity,
        b.damaged_quantity,
        b.date_added,
        l.full_name AS added_by_librarian
FROM    book b
JOIN    v_book_authors     va ON va.book_id = b.book_id
JOIN    v_book_call_number c  ON c.book_id  = b.book_id
JOIN    librarian          l  ON l.librarian_id = b.added_by;

-----------11 - Borrower Catalogue -----------
CREATE OR REPLACE VIEW v_borrower_catalogue AS
SELECT  b.book_id,
        b.title,
        va.authors,
        b.publisher,
        b.publication_year,
        c.call_number,
        CASE WHEN b.available_quantity > 0 THEN 'Available'
             ELSE 'Not available' END AS availability
FROM    book b
JOIN    v_book_authors     va ON va.book_id = b.book_id
JOIN    v_book_call_number c  ON c.book_id  = b.book_id;

-------- 12 - favourites --------------
CREATE OR REPLACE VIEW v_favourites AS
SELECT 'Student' AS borrower_type,
	s.university_id,
	s.full_name,
	b.title,
	sf.added_at
FROM student_favourite sf
JOIN student s USING (student_id)
JOIN book b USING (book_id)

UNION ALL
SELECT 'Faculty' AS borrower_type,
	f.university_id,
	f.full_name,
	b.title,
	ff.added_at
FROM faculty_favourite ff
JOIN faculty f USING (faculty_id)
JOIN book b USING (book_id);

-------- 13 - Admin View ----------
CREATE OR REPLACE VIEW v_admin_user_list AS
SELECT 	'Student' as borrower_type,
		s.university_id,
		s.full_name,
		s.email,
		s.department,
		s.date_added,
		a.full_name as added_by_admin
FROM student s
JOIN admin a ON a.admin_id = s.added_by

UNION ALL
SELECT  'Faculty',
        f.university_id,
        f.full_name,
        f.email,
        f.department,
        f.date_added,
        a.full_name
FROM    faculty f
JOIN    admin a ON a.admin_id = f.added_by;

------- 14 - Department summary -----------
CREATE OR REPLACE VIEW v_department_summary AS
SELECT  department,
        borrower_type,
        COUNT(*) AS total_users
FROM    v_admin_user_list
GROUP BY department, borrower_type
ORDER BY department, borrower_type;