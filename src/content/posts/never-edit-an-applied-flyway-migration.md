---
title: "Flyway checksum mismatch: never edit an applied migration"
description: "Flyway reports 'Migration checksum mismatch' when an applied migration changes, and 'Detected resolved migration not applied' for older versions. Tested fixes."
pubDate: 2026-12-28T08:00:00+05:30
tags: ["flyway", "postgresql", "database"]
---

> **How I checked this:** Tested on my laptop with Flyway OSS Edition 13.15.0 and PostgreSQL 16.16 in Docker. I did not run `repair`; what I say about it comes from the Flyway documentation.

**Short answer:** The Flyway error `Migration checksum mismatch` means that a migration file changed after it was applied. Revert the file and add a new migration; `repair` only rewrites the stored checksum and does not run the SQL again. `Detected resolved migration not applied` means that a new file has an older version than one already applied: rename it to a newer version.

"It is only a comment" and "I forgot a column" are two common reasons to edit a migration that already ran.
Flyway notices both. I wanted the exact messages in front of me, so I ran them against a throwaway database.

Setup: Flyway OSS Edition 13.15.0 in Docker, PostgreSQL 16.16 in a second container, and two files:
`V1__create_customers.sql` and `V3__add_email.sql`. The first `migrate` applied both.

## Edit a migration after it was applied

I added a `phone` column to `V1__create_customers.sql` and ran `migrate` again:

```text
ERROR: Validate failed: Migrations have failed validation
Migration checksum mismatch for migration version 1
-> Applied to database : 1823061704
-> Resolved locally    : 1187845413
Either revert the changes to the migration, or run repair to update the schema history.
```

Flyway keeps a checksum of each file in `flyway_schema_history`. Changing the SQL gives a different number, and
`migrate` stops before it runs anything.

The message offers `repair`. Per the Flyway documentation, `repair` realigns the stored checksums with the files. It
does not run the SQL again. If you changed a migration that already ran, repair makes the history look right while
production still has the old schema. I did not run it here, because the point is to avoid needing it.

The safe fix is to revert the file and add a new migration, `V4__add_phone.sql`.

## Add a migration with an older version

On a branch, someone adds `V2__add_phone.sql` while `V3` is already applied. That is what happens when two branches
pick the next number at the same time:

```text
ERROR: Validate failed: Migrations have failed validation
Detected resolved migration not applied to database: 2.
To ignore this migration, set -ignoreMigrationPatterns='*:ignored'.
To allow executing this migration, set -outOfOrder=true.
```

`outOfOrder` is off by default. There are two ways out.

Option one is to allow it once:

```text
Migrating schema "public" to version "2 - add phone" [out of order]
Successfully applied 1 migration to schema "public", now at version v2
```

This works, but look at that last line. It says "now at version v2" although `V3` was applied earlier. The `info`
table shows the truth: version 2 has the state `Out of Order` and was installed after version 3. Other environments
that apply the files in order will run them as `V2` then `V3`, so the same migrations ran in a different order on each
database. For a plain `ADD COLUMN` this is harmless. For anything that depends on another migration it is not.

Option two is to rename the file to a version newer than the latest one on the main branch. On a fresh database, I
renamed it to `V4__add_phone.sql`, and the next `migrate` applied it in order:

```text
Migrating schema "public" to version "4 - add phone"
Successfully applied 1 migration to schema "public", now at version v4
```

## What I do now

- Never change a migration that is on the main branch. Add a new one.
- When Flyway complains about a version, rename the new file. Do not turn on `outOfOrder` to make the error go away.
- Catch both mistakes before merge, so the error never reaches a shared database. A script that does this in CI is the
  subject of a later post on this blog.
