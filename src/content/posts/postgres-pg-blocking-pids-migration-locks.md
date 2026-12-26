---
title: "Who is blocking my migration? pg_blocking_pids in practice"
description: "A one-line ALTER TABLE can queue behind a long read and then block every other query. How to see the chain with pg_blocking_pids and cap it with lock_timeout."
pubDate: 2026-12-31T08:00:00+05:30
tags: ["postgresql", "database", "migrations"]
---

> **How I checked this:** Tested on my laptop with PostgreSQL 16.16 in Docker. `SET LOCAL lock_timeout` follows the PostgreSQL documentation; I ran plain `SET` in `psql` and did not run it through a migration tool. The diagrams are simplified pictures of what I measured.

**Short answer:** Query `pg_stat_activity` with `pg_blocking_pids(pid)` to see which session blocks your `ALTER TABLE`. Set `lock_timeout` so that the migration fails with `canceling statement due to lock timeout` instead of making every other query queue behind it.

A migration that adds one column looks harmless, and most of the time it is. The bad day is when the table has a
long-running transaction open. The `ALTER TABLE` waits for it, and then every query that arrives after the `ALTER`
waits too. I reproduced the whole chain on a local PostgreSQL 16.16 so I can recognise it quickly next time.

## Words to know first

- **Lock:** a mark that the database puts on a table while a statement uses it, so that two statements do not damage each other.
- **Transaction:** a group of statements that succeed or fail together. A lock lasts until its transaction ends.
- **Session and pid:** each connection to the database is a session with a process id (pid) that you can look up.
- **Migration:** a script that changes the structure of a table, for example `ALTER TABLE ... ADD COLUMN`.

![Session 99 reads the table and holds a lock for a long time. Session 106 runs ALTER TABLE and waits for session 99. Session 113 runs an ordinary SELECT and waits for the ALTER, even though it only wants to read.](/images/postgres-pg-blocking-pids-migration-locks/lock-queue.svg)

*Picture 1: the queue that I measured, from the back to the front.*

## The experiment

Three sessions against one table, `orders`:

1. A transaction that reads `orders` and then sleeps for 40 seconds (`BEGIN; SELECT * FROM orders; SELECT pg_sleep(40);`).
   A plain `SELECT` takes a lock that it keeps until the transaction ends.
2. The migration: `ALTER TABLE orders ADD COLUMN extra text;`
3. An ordinary application query: `SELECT count(*) FROM orders;`

## Who is blocked by whom

`pg_blocking_pids(pid)` returns the process IDs that a session is waiting for:

```sql
SELECT a.pid, a.state, a.wait_event_type, a.wait_event,
       pg_blocking_pids(a.pid) AS blocked_by,
       left(a.query, 40) AS query
FROM pg_stat_activity a
WHERE a.datname = 'postgres' AND a.pid <> pg_backend_pid()
ORDER BY a.pid;
```

```text
 pid | state  | wait_event_type | wait_event | blocked_by | query
-----+--------+-----------------+------------+------------+------------------------------------------
  99 | active | Timeout         | PgSleep    | {}         | BEGIN; SELECT * FROM orders; SELECT pg_s
 106 | active | Lock            | relation   | {99}       | ALTER TABLE orders ADD COLUMN extra text
 113 | active | Lock            | relation   | {106}      | SELECT count(*) FROM orders;
```

Read it from the bottom. The application query (113) waits for the `ALTER` (106), and the `ALTER` waits for the reader
(99). The reader that I started first has no blocker. `ADD COLUMN` needs an `ACCESS EXCLUSIVE` lock, which conflicts
with everything, and PostgreSQL queues later requests behind it instead of letting them overtake. That is how one
migration stops a whole table, even though the migration itself has not started.

In my test the reader was a `pg_sleep`, so its state is `active`. In a real incident the first row is more often a
session that says `idle in transaction`: someone, or some pool, opened a transaction and forgot it.

A shorter query that lists only the waiters and how long they have waited:

```sql
SELECT pid, now() - query_start AS waiting_for, wait_event_type, left(query, 40) AS query
FROM pg_stat_activity
WHERE cardinality(pg_blocking_pids(pid)) > 0;
```

In my run it showed the `ALTER` waiting for about 5 seconds and the `SELECT` for about 3 seconds.

## Put a ceiling on the wait

Set `lock_timeout` so the migration gives up and releases its place in the queue:

```text
postgres=# SET lock_timeout = '2s'; ALTER TABLE orders ADD COLUMN extra2 text;
ERROR:  canceling statement due to lock timeout
```

This is a failure that you can retry at a quiet moment, which is much better than a stuck table. In a migration file I
would use `SET LOCAL lock_timeout = '5s';` as the first statement, so it applies to that transaction only. I measured
plain `SET` in `psql`. The `SET LOCAL` form follows the PostgreSQL documentation, and I did not run it through a
migration tool.

When I let the original blocker finish, the queued `ALTER` ran, `blocked_sessions` went to 0, and `\d orders` showed the
new column `extra`.

![The migration asks for the lock. With lock_timeout set to 2 seconds it waits at most 2 seconds and then fails with the error canceling statement due to lock timeout. Nothing else was blocked for long, and you can try again later.](/images/postgres-pg-blocking-pids-migration-locks/lock-timeout.svg)

*Picture 2: a failure that you can retry is better than a stuck table.*

## Checklist

- Before a migration on a busy table, look for `idle in transaction` sessions.
- Run migrations with a `lock_timeout` and retry on failure.
- Cancel a blocker only after you know whose it is. `pg_cancel_backend(pid)` cancels the current query, and
  `pg_terminate_backend(pid)` closes the connection.
