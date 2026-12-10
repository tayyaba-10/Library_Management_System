# How to run the library project

## Requirements

- PostgreSQL 16 and pgAdmin (or `psql`)
- Node.js and npm

## Set up a fresh database

1. In pgAdmin, create an empty database named `library_management`.
2. Open that database's Query Tool and run the SQL files in this order:

   1. `01_schema.sql`
   2. `02_seed.sql`
   3. `03_views.sql`
   4. `04_triggers.sql`
   5. `04b_reservation_notify.sql`
   6. `05_functions.sql`
   7. `06_procedures.sql`
   8. `07_app_procedures.sql`
   9. `08_roles.sql`
   10. `09_borrower_extras.sql`
   11. `10_profile_photos.sql`
   12. `11_book_summaries.sql`
   13. `12_user_preferences_and_workflows.sql`

   These SQL files are in the project root, alongside this guide.
3. Optional: run `99_tests_triggers.sql` and `99_tests_procedures.sql` after setup.
   They roll back their test changes.

**Warning:** `01_schema.sql` drops and recreates tables. `02_seed.sql` clears and
repopulates data. Run them only when setting up a fresh database, not on a database
whose data you need to keep.

## Configure and start the app

1. If `backend\.env` does not already exist, copy `backend\.env.example` to
   `backend\.env`. Set `DB_PASSWORD` to your PostgreSQL password and replace
   `JWT_SECRET` with a private random value. Leave SMTP settings blank unless email
   notifications are needed; configure them to send real email.
2. Open a PowerShell terminal in `backend` and run:

   ```powershell
   npm.cmd install
   npm.cmd start
   ```

3. In a **second** PowerShell terminal, open `frontend` and run:

   ```powershell
   npm.cmd install
   npm.cmd run dev
   ```

4. Open the Vite URL shown in the terminal (normally `http://localhost:5173`).
   Keep both terminals running. The backend uses port 5000.

The seed accounts use the password `Password@123`; for example, sign in as
`admin01`. Change demo credentials before using real data.

## Existing database

Do not rerun `01_schema.sql` or `02_seed.sql`. Apply only migrations that are not
already present: `10_profile_photos.sql`, `11_book_summaries.sql`, then
`12_user_preferences_and_workflows.sql`. If the database predates the borrower
catalogue additions, also run `09_borrower_extras.sql` after the earlier schema,
views, functions, and procedures are in place.
