---
title: "Flyway checksum mismatch: never edit an applied migration"
description: "Flyway reports 'Migration checksum mismatch' when an applied migration changes, and 'Detected resolved migration not applied' for older versions. Tested fixes."
pubDate: 2026-12-28T08:00:00+05:30
tags: ["flyway", "postgresql", "database"]
---

> **How I checked this:** Tested on my laptop with Flyway OSS Edition 13.15.0 and PostgreSQL 16.16 in Docker, including the history table below. I did not run `repair`; what I say about it comes from the Flyway documentation. The diagrams are simplified pictures of what I measured.

**Short answer:** The Flyway error `Migration checksum mismatch` means that a migration file changed after it was applied. Revert the file and add a new migration; `repair` only rewrites the stored checksum and does not run the SQL again. `Detected resolved migration not applied` means that a new file has an older version than one already applied: rename it to a newer version.

"It is only a comment" and "I forgot a column" are two common reasons to edit a migration that already ran. Flyway notices
both. This post explains why, from the beginning, and shows the exact messages that I got on a throwaway database.

## Five words to know first

- **Database migration.** A small SQL file that changes the structure of a database, for example "add a column". You
  keep these files next to your code, so every environment gets the same changes.
- **Flyway.** A tool that runs the migration files against a database, in order, and each file only once.
- **Version.** The number in the file name. `V3__add_email.sql` has version 3. Flyway runs files from the lowest version
  to the highest.
- **History table.** A table that Flyway creates in your database, called `flyway_schema_history`. Think of it as
  Flyway's notebook: it writes down which files it has already run.
- **Checksum.** A number that is calculated from the content of a file, like a fingerprint. If the file changes, the
  number changes.

![You write two numbered SQL files, V1 create customers and V3 add email. Flyway runs the new files against your database and writes each file's version and checksum into its notebook, the table flyway_schema_history.](/images/flyway-migrations/how-flyway-works.svg)

*Picture 1: Flyway runs the files and writes each one into its notebook.*

## What the notebook looks like

My setup: Flyway OSS Edition 13.15.0 in Docker, PostgreSQL 16.16 in a second container, and two files:
`V1__create_customers.sql` and `V3__add_email.sql`. After the first `migrate`, I looked into the notebook:

```text
 rank | version |   description    |  checksum   | success
------+---------+------------------+-------------+---------
    1 | 1       | create customers |  1823061704 | t
    2 | 3       | add email        | -1698272047 | t
```

Each file has one row, with its version and its checksum. Before every run, Flyway compares the files on disk with these
rows. Most of the time they agree and it only runs what is new. When they do not agree, it stops. There are two common
ways to cause that.

## Mistake 1: edit a migration after it was applied

I added a `phone` column to `V1__create_customers.sql` and ran `migrate` again. The content of the file changed, so its
checksum changed:

![The file V1 on disk was edited and now has the checksum 1187845413. Flyway's notebook says version 1 was applied with the checksum 1823061704. The numbers do not match, so Flyway stops and reports Migration checksum mismatch. The fix is to undo the edit and put the change in a new file.](/images/flyway-migrations/edit-applied-file.svg)

*Picture 2: the fingerprint on disk is not the fingerprint in the notebook.*

```text
ERROR: Validate failed: Migrations have failed validation
Migration checksum mismatch for migration version 1
-> Applied to database : 1823061704
-> Resolved locally    : 1187845413
Either revert the changes to the migration, or run repair to update the schema history.
```

`Applied to database` is the number in the notebook, and `Resolved locally` is the number of the file now. Flyway stops
before it runs anything. The notebook did not change either: the same two rows were still there afterwards.

The message offers `repair`. Per the Flyway documentation, `repair` realigns the stored checksums with the files. It
does not run the SQL again. If you changed a migration that already ran, repair makes the notebook look right while
production still has the old structure. I did not run it here, because the point is to avoid needing it.

The safe fix is to revert the file and add a new migration, `V4__add_phone.sql`.

## Mistake 2: add a migration with an older version

Now the file is back to normal, and someone adds `V2__add_phone.sql` while `V3` is already applied. That is what happens
when two branches pick the next number at the same time:

![The database has already applied version 1 and then version 3. A new file with version 2 arrives from another branch. Two is lower than three, but three has already run, so Flyway stops. Way 1 is to rename the file to version 4. Way 2 is to allow out of order, which runs version 2 after 3 here but before 3 on a database that is built from zero.](/images/flyway-migrations/older-version.svg)

*Picture 3: version 2 is new, but the database is already past it.*

```text
ERROR: Validate failed: Migrations have failed validation
Detected resolved migration not applied to database: 2.
To ignore this migration, set -ignoreMigrationPatterns='*:ignored'.
To allow executing this migration, set -outOfOrder=true.
```

`outOfOrder` is off by default. There are two ways out.

**Way 1: rename the file** (my choice) to a version newer than the latest one on the main branch. On a fresh database, I renamed it
to `V4__add_phone.sql`, and the next `migrate` applied it in order:

```text
Migrating schema "public" to version "4 - add phone"
Successfully applied 1 migration to schema "public", now at version v4
```

**Way 2: allow it once.** With `-outOfOrder=true`, Flyway ran the file:

```text
Migrating schema "public" to version "2 - add phone" [out of order]
Successfully applied 1 migration to schema "public", now at version v2
```

This works, but look at the last line. It says "now at version v2" although `V3` was applied earlier. The notebook shows
the real order:

```text
 rank | version |   description    |  checksum   | success
------+---------+------------------+-------------+---------
    1 | 1       | create customers |  1823061704 | t
    2 | 3       | add email        | -1698272047 | t
    3 | 2       | add phone        |  -187606972 | t
```

Version 2 was written third, after version 3, and `flyway info` marks it with the state `Out of Order`. A database that is
built from zero will run the files as 1, 2, 3, so the same files ran in a different order on each database. For a plain
`ADD COLUMN` this is harmless. For anything that depends on another migration it is not.

## What I do now

- Never change a migration that is on the main branch. Add a new one.
- When Flyway complains about a version, rename the new file. Do not turn on `outOfOrder` to make the error go away.
- Catch both mistakes before merge, so the error never reaches a shared database. A script that does this in CI is the
  subject of a later post on this blog.
