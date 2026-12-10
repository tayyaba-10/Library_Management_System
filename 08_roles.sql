--------------------* ROLES *-----------------------
--
-- Design: the three app roles get NO table access. They can only
--   * SELECT from the views listed for them, and
--   * EXECUTE the functions/procedures listed for them.
-- All fn_* / sp_* routines run as their owner (SECURITY DEFINER), so the
-- triggers and table writes inside them work without table privileges.
--
-- CHANGE THE PASSWORDS before you demo or submit.

-- 1. Login roles -------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'library_borrower') THEN
        CREATE ROLE library_borrower  LOGIN PASSWORD 'change_me_borrower';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'library_librarian') THEN
        CREATE ROLE library_librarian LOGIN PASSWORD 'change_me_librarian';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'library_admin') THEN
        CREATE ROLE library_admin     LOGIN PASSWORD 'change_me_admin';
    END IF;
END $$;

-------------- 02 - Make every routine run with its owner's rights --------------------
DO $$
DECLARE
    r record;
BEGIN
    FOR r IN
        SELECT p.oid::regprocedure AS sig, p.prokind
        FROM   pg_proc p
        JOIN   pg_namespace n ON n.oid = p.pronamespace
        WHERE  n.nspname = 'public'
          AND  (p.proname LIKE 'sp\_%' OR p.proname LIKE 'fn\_%'
                OR p.proname IN ('notify_next_reservation', 'expire_reservations'))
    LOOP
        EXECUTE format('ALTER %s %s SECURITY DEFINER SET search_path = public, pg_temp',
                       CASE r.prokind WHEN 'p' THEN 'PROCEDURE' ELSE 'FUNCTION' END,
                       r.sig);
    END LOOP;
END $$;

----------- 03 - Lock everything down, then grant back only what each role needs ----
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE EXECUTE ON ALL ROUTINES IN SCHEMA public FROM PUBLIC;   -- PostgreSQL 11+

DO $$
BEGIN
    EXECUTE format('GRANT CONNECT ON DATABASE %I TO library_borrower, library_librarian, library_admin',
                   current_database());
END $$;
GRANT USAGE ON SCHEMA public TO library_borrower, library_librarian, library_admin;

---------------------- 04 - Everyone: login --------------------
GRANT EXECUTE ON FUNCTION fn_login(text, text)
    TO library_borrower, library_librarian, library_admin;

--------------- 05 - Borrower (student / faculty) --------------------------------
GRANT SELECT ON v_borrower_catalogue, v_my_loans, v_favourites TO library_borrower;

GRANT EXECUTE ON FUNCTION fn_can_borrow(text, text),
                          fn_queue_position(integer),
                          fn_borrower_charges(text, integer),
                          fn_find_borrower(text)
      TO library_borrower;

GRANT EXECUTE ON PROCEDURE sp_issue_book(text, text, integer),
                           sp_checkin_by_barcode(text, text, numeric),
                           sp_reissue_loan(integer, integer),
                           sp_reserve_book(text, text, integer),
                           sp_cancel_reservation(integer, text),
                           sp_confirm_damage(integer),
                           sp_dispute_damage(integer),
                           sp_add_favourite(text, integer),
                           sp_remove_favourite(text, integer)
      TO library_borrower;

------------------- 06 - Librarian ---------------------------
GRANT SELECT ON v_librarian_catalogue, v_overdue_loans, v_unavailable_books,
                v_pending_damage_loans, v_current_borrowers,
                v_reservation_notifications
      TO library_librarian;

GRANT EXECUTE ON FUNCTION fn_loan_late_fee(integer),
                          fn_damage_charge(integer),
                          fn_borrower_charges(text, integer),
                          fn_find_borrower(text),
                          fn_book_id_by_barcode(text),
                          fn_valid_barcode(text)
      TO library_librarian;

GRANT EXECUTE ON PROCEDURE sp_return_book(integer, boolean, numeric),
                           sp_resolve_dispute(integer, boolean),
                           sp_post_damage_charge(integer),
                           sp_repair_book(integer, integer),
                           sp_add_book(integer, text, text, text, text, text, integer, numeric, integer, text[], text, text, integer),
                           sp_update_book(integer, text, text, text, numeric),
                           sp_add_copies(integer, integer),
                           sp_run_maintenance()
      TO library_librarian;

--------------------- 07 - Admin -----------------------------------
GRANT SELECT ON v_admin_user_list, v_department_summary TO library_admin;

GRANT EXECUTE ON FUNCTION fn_borrower_charges(text, integer) TO library_admin;

GRANT EXECUTE ON PROCEDURE sp_add_student(integer, text, text, text, text, text, integer),
                           sp_add_faculty(integer, text, text, text, text, text, integer),
                           sp_update_student(integer, text, text, text),
                           sp_update_faculty(integer, text, text, text),
                           sp_set_password(text, integer, text)
      TO library_admin;