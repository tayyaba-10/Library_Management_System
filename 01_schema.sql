-- =====================================================
-- 01_schema.sql  -  University Library Management System (PostgreSQL)
-- Drops and recreates all tables. Run on an empty database (library_manage).
-- =====================================================
DROP TABLE IF EXISTS faculty_favourite, student_favourite, reservation, loan,
                     book_author, book, author, faculty, student, librarian, admin CASCADE;

CREATE TABLE admin (
    admin_id      INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL UNIQUE,
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL
);

CREATE TABLE librarian (
    librarian_id  INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    staff_id      INT          NOT NULL UNIQUE,
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL
);

CREATE TABLE author (
    author_id   INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    author_name VARCHAR(100) NOT NULL,
    nationality VARCHAR(100)
);

CREATE TABLE student (
    student_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    university_id VARCHAR(20)  NOT NULL UNIQUE CHECK (university_id ~ '^[0-9]+$'),
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    department    VARCHAR(100) NOT NULL,
    date_added    DATE NOT NULL DEFAULT CURRENT_DATE,
    added_by      INT  NOT NULL REFERENCES admin(admin_id)
);

CREATE TABLE faculty (
    faculty_id    INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    university_id VARCHAR(20)  NOT NULL UNIQUE CHECK (university_id ~ '^[0-9]+$'),
    full_name     VARCHAR(100) NOT NULL,
    email         VARCHAR(100) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    department    VARCHAR(100) NOT NULL,
    date_added    DATE NOT NULL DEFAULT CURRENT_DATE,
    added_by      INT  NOT NULL REFERENCES admin(admin_id)
);

CREATE TABLE book (
    book_id            INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    isbn13             VARCHAR(17)  NOT NULL UNIQUE,
    barcode            CHAR(13)     NOT NULL UNIQUE CHECK (barcode ~ '^[0-9]{13}$'),
    title              VARCHAR(200) NOT NULL,
    subtitle           VARCHAR(200),
    ddc_number         VARCHAR(20)  NOT NULL,
    author_mark        VARCHAR(50)  NOT NULL,
    publication_year   INT CHECK (publication_year BETWEEN 1000 AND 2100),
    publisher          VARCHAR(100),
    price              NUMERIC(10,2) NOT NULL CHECK (price >= 0),
    quantity           INT NOT NULL CHECK (quantity >= 0),
    available_quantity INT NOT NULL CHECK (available_quantity >= 0),
    damaged_quantity   INT NOT NULL DEFAULT 0 CHECK (damaged_quantity >= 0),
    date_added         DATE NOT NULL DEFAULT CURRENT_DATE,
    added_by           INT NOT NULL REFERENCES librarian(librarian_id),
    CHECK (available_quantity + damaged_quantity <= quantity)
);

CREATE TABLE book_author (
    book_id      INT NOT NULL REFERENCES book(book_id)     ON DELETE CASCADE,
    author_id    INT NOT NULL REFERENCES author(author_id),
    author_order INT NOT NULL DEFAULT 1 CHECK (author_order >= 1),
    PRIMARY KEY (book_id, author_id)
);

CREATE TABLE loan (
    loan_id              INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id           INT REFERENCES student(student_id),
    faculty_id           INT REFERENCES faculty(faculty_id),
    book_id              INT NOT NULL REFERENCES book(book_id),
    issued_at            TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    due_date             DATE NOT NULL,
    returned_at          TIMESTAMP,
    issue_type           VARCHAR(10) NOT NULL DEFAULT 'NEW'
                         CHECK (issue_type IN ('NEW', 'REISSUE')),
    damage_status        VARCHAR(10) NOT NULL DEFAULT 'NONE'
                         CHECK (damage_status IN ('NONE','PENDING','CONFIRMED','DISPUTED','POSTED')),
    damage_email_sent_at TIMESTAMP,
    damage_confirmed_at  TIMESTAMP,
    damage_posted_at     TIMESTAMP,
    CHECK ((student_id IS NOT NULL AND faculty_id IS NULL)
        OR (student_id IS NULL AND faculty_id IS NOT NULL)),
    CHECK (returned_at IS NULL OR returned_at >= issued_at)
);

CREATE TABLE reservation (
    reservation_id     INT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    student_id         INT REFERENCES student(student_id),
    faculty_id         INT REFERENCES faculty(faculty_id),
    book_id            INT NOT NULL REFERENCES book(book_id),
    reserved_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at         TIMESTAMP NOT NULL,
    reservation_status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
                       CHECK (reservation_status IN ('ACTIVE','FULFILLED','CANCELLED','EXPIRED')),
    notified_at        TIMESTAMP,
    CHECK ((student_id IS NOT NULL AND faculty_id IS NULL)
        OR (student_id IS NULL AND faculty_id IS NOT NULL))
);

CREATE TABLE student_favourite (
    student_id INT NOT NULL REFERENCES student(student_id),
    book_id    INT NOT NULL REFERENCES book(book_id) ON DELETE CASCADE,
    added_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (student_id, book_id)
);

CREATE TABLE faculty_favourite (
    faculty_id INT NOT NULL REFERENCES faculty(faculty_id),
    book_id    INT NOT NULL REFERENCES book(book_id) ON DELETE CASCADE,
    added_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (faculty_id, book_id)
);

CREATE INDEX idx_loan_book        ON loan(book_id);
CREATE INDEX idx_loan_student     ON loan(student_id);
CREATE INDEX idx_loan_faculty     ON loan(faculty_id);
CREATE INDEX idx_reservation_book ON reservation(book_id, reservation_status);
