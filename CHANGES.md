# Database changes (first real run, PostgreSQL 16)

Run order: 01_schema, 02_seed, 03_views, 04_triggers, 04b_reservation_notify, 05_functions,
06_procedures, 07_app_procedures, 08_roles, 09_borrower_extras, 10_profile_photos,
11_book_summaries, 12_user_preferences_and_workflows. Or run `library_full.sql` once on an
empty database, then apply the additive feature migrations.
Tests (run afterwards, they roll back): 99_tests_triggers.sql, 99_tests_procedures.sql.

Result on a fresh database: library_full.sql loads with no errors; 32/32 trigger checks and 22/22
procedure checks pass.

## Run locally

The backend and frontend have separate `package.json` files, so run each from its own folder in
separate terminals. Copy `backend/.env.example` to `backend/.env` and set your local PostgreSQL
password and a private JWT secret. Start the backend with `npm.cmd start` from `backend`, then
start the frontend with `npm.cmd run dev` from `frontend`.

For an existing database, do not rerun `01_schema.sql`. Apply migrations `10`, `11`, and `12` in
order; they are additive and safe to rerun. They add profile photos, book summaries, themes, and
account/email workflow tables. The current local `library_management` database has them applied.

## Librarian management screens

The librarian dashboard now has working `/fines` and `/reservations` pages. Their protected
`/api/librarian` endpoints expose pending, disputed, confirmed, and posted damage cases; late fees
from `v_loan_late_fee`; reservation queue/status data; damage workflow procedures; reservation
cancellation; and the existing reservation maintenance procedure. No database migration or schema
rerun is required.

Librarians can send a 24-hour-throttled email for eligible overdue loans, recorded damage cases, and
reservations currently held for collection. Configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`,
`SMTP_USER`, `SMTP_PASSWORD`, and `MAIL_FROM` in `backend/.env`; without SMTP settings the send
endpoint reports that email is unavailable instead of claiming delivery. Delivery attempts are
recorded in `library_email_log`. Reservation `notified_at` still records the database hold and is
not proof that an email was sent. Damage-charge posting changes the loan damage status; there is no
separate payment ledger.
Database integration testing still requires valid local PostgreSQL credentials and existing test
records.

## Borrower catalogue and account pages

Students and faculty now have working catalogue, personal-loans, reservations, and saved-books
pages. The catalogue supports title/author/publisher/ISBN search, author and country filters,
publication-year and availability filters, and Open Library subject matching. Book covers and
subjects are looked up from Open Library using the book title and author because the database ISBNs
are not indexed there. Search and description API requests pass through authenticated backend
routes so browser CORS restrictions do not block catalogue discovery. Cover images are also served
through the backend so browser certificate errors from the external image host do not leave blank
cover panels. The catalogue descriptions use the 450 summaries supplied in the three
research documents plus 50 original summaries for the remaining titles. Run
`11_book_summaries.sql` once to add these summaries to an existing catalogue; it is safe to rerun
and does not rebuild tables. Missing covers are explicitly shown as unavailable rather than
replaced with fabricated images. Borrowers can save books, reserve unavailable titles, cancel
active reservations, and see their own account history.

All account types have a profile page with their own account details and an optional uploaded
profile photo. Photos are restricted to JPEG, PNG, or WebP and 2 MB. `10_profile_photos.sql`
adds the photo columns without rebuilding existing tables. On a fresh database, run it after
`library_full.sql`; on an existing database, run only that additive migration if the columns are
not already present. The current local `library_management` database already has these columns.

## Themes, account requests, and barcode scanning

Each profile can choose Classic, Pixel pastel light, or Pixel pastel dark. Students and faculty
default to the light theme; admin and librarian accounts default to Classic. The soft pixel-grid
texture is CSS-only, and preferences are stored on the account.

Members can submit a request to change their name, email, or department from their profile.
Administrators and librarians can review, approve, or reject requests from Profile requests; an
approved change is applied to the account record only after review.

Librarians can browse the entire catalogue, search/filter titles, edit subtitle/publisher/year/
classification/author-mark/price, and add copies through the inventory procedure. Title, ISBN, and
barcode are intentionally read-only. Administrators can open a read-only preview of the same public
catalogue; personal loans, reservations, and saved books remain private to each member.

Issue and return forms support camera scanning in browsers that expose the BarcodeDetector API.
Open the app on `localhost` or HTTPS, choose Scan with camera, and grant camera permission. A USB
barcode scanner also works by typing its digits into the barcode input. For returns, scan the
title-level barcode, choose the correct active loan from the matches, then complete the return;
barcodes identify titles in this database, not individual physical copies.


