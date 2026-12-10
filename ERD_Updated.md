# Northstar University Library — Updated ERD

This ERD reflects the current PostgreSQL schema: the milestone's core library model,
the favourite junction tables, and the later profile and email workflow additions.
The diagram is Mermaid source and renders in GitHub or a Mermaid-compatible Markdown
preview.

```mermaid
erDiagram
    ADMIN {
        INT admin_id PK
        VARCHAR(50) username UK
        VARCHAR(100) full_name
        VARCHAR(100) email UK
        VARCHAR(255) password_hash
        TEXT profile_photo
        VARCHAR(20) theme_preference
    }

    LIBRARIAN {
        INT librarian_id PK
        INT staff_id UK
        VARCHAR(100) full_name
        VARCHAR(100) email UK
        VARCHAR(255) password_hash
        TEXT profile_photo
        VARCHAR(20) theme_preference
    }

    STUDENT {
        INT student_id PK
        VARCHAR(20) university_id UK
        VARCHAR(100) full_name
        VARCHAR(100) email UK
        VARCHAR(255) password_hash
        VARCHAR(100) department
        DATE date_added
        INT added_by FK
        TEXT profile_photo
        VARCHAR(20) theme_preference
    }

    FACULTY {
        INT faculty_id PK
        VARCHAR(20) university_id UK
        VARCHAR(100) full_name
        VARCHAR(100) email UK
        VARCHAR(255) password_hash
        VARCHAR(100) department
        DATE date_added
        INT added_by FK
        TEXT profile_photo
        VARCHAR(20) theme_preference
    }

    AUTHOR {
        INT author_id PK
        VARCHAR(100) author_name
        VARCHAR(100) nationality
    }

    BOOK {
        INT book_id PK
        VARCHAR(17) isbn13 UK
        CHAR(13) barcode UK
        VARCHAR(200) title
        VARCHAR(200) subtitle
        VARCHAR(20) ddc_number
        VARCHAR(50) author_mark
        INT publication_year
        VARCHAR(100) publisher
        NUMERIC(10,2) price
        INT quantity
        INT available_quantity
        INT damaged_quantity
        DATE date_added
        INT added_by FK
        TEXT book_summary
    }

    BOOK_AUTHOR {
        INT book_id PK, FK
        INT author_id PK, FK
        INT author_order
    }

    LOAN {
        INT loan_id PK
        INT student_id FK
        INT faculty_id FK
        INT book_id FK
        TIMESTAMP issued_at
        DATE due_date
        TIMESTAMP returned_at
        VARCHAR(10) issue_type
        VARCHAR(10) damage_status
        TIMESTAMP damage_email_sent_at
        TIMESTAMP damage_confirmed_at
        TIMESTAMP damage_posted_at
    }

    RESERVATION {
        INT reservation_id PK
        INT student_id FK
        INT faculty_id FK
        INT book_id FK
        TIMESTAMP reserved_at
        TIMESTAMP expires_at
        VARCHAR(20) reservation_status
        TIMESTAMP notified_at
    }

    STUDENT_FAVOURITE {
        INT student_id PK, FK
        INT book_id PK, FK
        TIMESTAMP added_at
    }

    FACULTY_FAVOURITE {
        INT faculty_id PK, FK
        INT book_id PK, FK
        TIMESTAMP added_at
    }

    PROFILE_CHANGE_REQUEST {
        BIGINT request_id PK
        VARCHAR(20) requester_role
        INT requester_user_id
        JSONB requested_changes
        TEXT reason
        VARCHAR(20) request_status
        VARCHAR(20) reviewed_by_role
        INT reviewed_by_user_id
        TEXT reviewer_note
        TIMESTAMPTZ created_at
        TIMESTAMPTZ reviewed_at
    }

    LIBRARY_EMAIL_LOG {
        BIGINT email_log_id PK
        VARCHAR(30) notification_type
        INT loan_id FK
        INT reservation_id FK
        VARCHAR(255) recipient_email
        INT sent_by_librarian_id FK
        TEXT provider_message_id
        TIMESTAMPTZ sent_at
    }

    ADMIN ||--o{ STUDENT : creates
    ADMIN ||--o{ FACULTY : creates
    LIBRARIAN ||--o{ BOOK : adds

    BOOK ||--o{ BOOK_AUTHOR : has
    AUTHOR ||--o{ BOOK_AUTHOR : credited_in

    STUDENT o|--o{ LOAN : borrower
    FACULTY o|--o{ LOAN : borrower
    BOOK ||--o{ LOAN : loaned_as

    STUDENT o|--o{ RESERVATION : borrower
    FACULTY o|--o{ RESERVATION : borrower
    BOOK ||--o{ RESERVATION : reserved_as

    STUDENT ||--o{ STUDENT_FAVOURITE : saves
    BOOK ||--o{ STUDENT_FAVOURITE : saved_by
    FACULTY ||--o{ FACULTY_FAVOURITE : saves
    BOOK ||--o{ FACULTY_FAVOURITE : saved_by

    LIBRARIAN ||--o{ LIBRARY_EMAIL_LOG : sends
    LOAN o|--o{ LIBRARY_EMAIL_LOG : may_log
    RESERVATION o|--o{ LIBRARY_EMAIL_LOG : may_log
```

## Relationship and constraint notes

- Each loan and reservation belongs to **exactly one** borrower type: a student or a
  faculty member. The database enforces this with an XOR check; the two borrower
  foreign keys are nullable individually.
- Each email-log row points to **exactly one** loan or reservation. Reservation
  availability messages reference reservations; overdue and damage notices reference
  loans.
- `PROFILE_CHANGE_REQUEST.requester_role` / `requester_user_id` and
  `reviewed_by_role` / `reviewed_by_user_id` are polymorphic references, not foreign
  keys to a single account table. The ERD therefore shows the request table without
  invented FK relationships.
- `STUDENT_FAVOURITE`, `FACULTY_FAVOURITE`, and `BOOK_AUTHOR` are composite-key
  junction tables. `theme_preference`, `profile_photo`, and `book_summary` are
  added columns on existing entities, not new entities.
- This model follows [01_schema.sql](./01_schema.sql) and additive migrations
  [10_profile_photos.sql](./10_profile_photos.sql),
  [11_book_summaries.sql](./11_book_summaries.sql), and
  [12_user_preferences_and_workflows.sql](./12_user_preferences_and_workflows.sql).
