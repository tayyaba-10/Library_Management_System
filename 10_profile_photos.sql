-- Add profile-photo storage without rebuilding existing user tables.
ALTER TABLE admin
    ADD COLUMN IF NOT EXISTS profile_photo TEXT;

ALTER TABLE librarian
    ADD COLUMN IF NOT EXISTS profile_photo TEXT;

ALTER TABLE student
    ADD COLUMN IF NOT EXISTS profile_photo TEXT;

ALTER TABLE faculty
    ADD COLUMN IF NOT EXISTS profile_photo TEXT;
