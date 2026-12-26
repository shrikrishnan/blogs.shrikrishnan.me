---
title: "Make a job safe to run twice: INSERT ... ON CONFLICT DO NOTHING"
description: "A unique key plus ON CONFLICT DO NOTHING turns a duplicate delivery into INSERT 0 0. Measured on PostgreSQL 16, including two deliveries at the same moment."
pubDate: 2027-01-17T08:00:00+05:30
tags: ["postgresql", "idempotency", "architecture"]
---

> **How I checked this:** Tested on PostgreSQL 16 in Docker. The diagrams are simplified pictures of what I measured.

**Short answer:** `INSERT ... ON CONFLICT (key) DO NOTHING` returns `INSERT 0 0` for a duplicate, and it waits for a concurrent insert of the same key. Use it with a unique key to make a job safe to run twice.

In the [post about EventBridge timeouts](/posts/eventbridge-api-destination-5-second-timeout/) I said that a job should
record its event id in a table with a unique key, so that a duplicate delivery does nothing. I wrote the SQL from
memory. This post is the check that it behaves as I claimed, including the case where the duplicate arrives while the
first copy is still running.

## Words to know first

- **Idempotent:** running it twice has the same result as running it once.
- **Unique key:** a column (or columns) in which the database refuses duplicates. A primary key is one.
- **Transaction:** a group of statements whose changes become visible together when it commits.
- **Row count:** the number that `INSERT` reports: `INSERT 0 1` means one row was inserted, `INSERT 0 0` means none.

![The first delivery runs INSERT with ON CONFLICT DO NOTHING and the command reports INSERT 0 1, so the work is done. The second delivery of the same event reports INSERT 0 0, so nothing is inserted and the handler stops.](/images/postgres-on-conflict-do-nothing-idempotent-jobs/first-and-second-delivery.svg)

*Picture 1: the row count tells you whether the event is new.*

## The table and the statement

```sql
create table job_run (
  event_id   text primary key,
  started_at timestamptz not null default now()
);

insert into job_run (event_id) values ('evt-1')
on conflict (event_id) do nothing;
```

PostgreSQL 16, `psql`:

```text
first delivery:               INSERT 0 1
same event delivered again:   INSERT 0 0
```

The last number in the command tag is the count of rows that were really inserted. A duplicate does not raise an error
and inserts nothing. The same statement without `ON CONFLICT` fails on the second run:

```text
ERROR:  duplicate key value violates unique constraint "job_run_pkey"
DETAIL:  Key (event_id)=(evt-1) already exists.
```

In application code, most database drivers return that same count as the number of affected rows. If it is `0`, the
event was seen before, and the handler can answer success and stop.

## Two deliveries at the same moment

The case that worries me more is the second copy arriving while the first is still inside its transaction. I held the
first insert open for 3 seconds (`BEGIN; INSERT ...; SELECT pg_sleep(3); COMMIT;`) and sent the second one a second
later:

```text
second delivery returned 'INSERT 0 0' after 2.3 s
rows with that id: 1
```

The second insert waited for the first transaction to finish, then saw the committed row and did nothing. There was no
duplicate, and I did not need a `SELECT` first. A check like "select the id, and if it is missing, insert it" can fail
in exactly this window, because both copies see "missing". The unique key closes it, because the database decides.

![Session A inserts the id and keeps its transaction open for 3 seconds. Session B tries to insert the same id and waits about 2.3 seconds. When A commits, B reports INSERT 0 0, and the table has one row with that id.](/images/postgres-on-conflict-do-nothing-idempotent-jobs/two-at-the-same-moment.svg)

*Picture 2: the database decides who is first, so there is no gap between a check and an insert.*

## What it does not solve

- **A crash after the insert.** If the job writes its row, starts the work and dies, the retry sees the row and does
  nothing, and the work is never done. The row should mean "claimed", not "done". Add a status and a finish time, and
  treat a claim that is too old as abandoned.
- **Side effects outside the database.** An e-mail that was sent twice stays sent twice. Make the external call
  idempotent as well, or record it in the same transaction as the claim.
- **Keys that are not stable.** The key must be the same for every delivery of the same event. An id that is made up
  fresh on each attempt, for example a new UUID per request, defeats it.

## Takeaway

Let the database enforce "once". It is one unique constraint, one clause, and a check of the affected row count.
