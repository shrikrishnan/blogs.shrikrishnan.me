---
title: "A small audit table for scheduled jobs: status, counts, errors"
description: "One table answers 'did last night's job run?': status, timings, a JSONB summary of counts and an error message. The four queries I run on it."
pubDate: 2027-01-20T08:00:00+05:30
tags: ["postgresql", "observability", "scheduled-jobs"]
---

> **How I checked this:** Tested on PostgreSQL 16 in Docker, with sample data. The diagrams are simplified pictures of what I measured.

**Short answer:** Record each run of a scheduled job in a table with a status, timestamps and a JSONB `result_summary`. Then `distinct on (job)` gives the latest run, and a `not exists` query finds the jobs without a finished run.

"Did the nightly job run, and did it do anything?" is a question that I used to answer by searching logs. Logs rotate,
they are noisy, and a job that never started leaves nothing to search for. A small table in the database that the job
already uses answers the question with a query, and it also keeps the answer for months.

## Words to know first

- **Scheduled job:** a program that runs by itself at set times, for example every night.
- **Audit table:** a table in which each run writes down what it did, so that you can ask questions later.
- **JSONB:** a column type for structured data. Here it holds a small set of counts.
- **Status:** `started`, `finished` or `failed`. A run that never ended stays `started`, so it is visible.

![When the job starts it inserts a row with the status started. Then it does its work. When it ends it updates the row to finished or failed and adds the result summary and the finish time.](/images/postgres-job-audit-table-scheduled-jobs/life-of-a-run.svg)

*Picture 1: one row per run, written twice.*

## The table

```sql
create table job_audit (
  id             bigserial primary key,
  job            text        not null,
  started_at     timestamptz not null,
  finished_at    timestamptz,
  status         text        not null check (status in ('started', 'finished', 'failed')),
  result_summary jsonb,
  error_message  text
);
```

The job writes a `started` row when it begins, and updates it to `finished` or `failed` at the end. `result_summary`
holds a flat JSON object of counts, such as `{"selected":120,"inserted":118,"skipped":2}`. A `jsonb` column fits here,
because every job has its own counters and you do not want a new column for each. Keep the values to plain numbers,
so they can be summed.

## The queries

I filled the table with four runs on PostgreSQL 16: two runs of `nightly-sync`, a failed `cleanup` 25 hours ago, and a
`cleanup` that started an hour ago and never ended.

**The latest run of each job:**

```sql
select distinct on (job) job, status,
       round(extract(epoch from now() - started_at) / 3600) as hours_ago,
       finished_at - started_at as took
from job_audit
order by job, started_at desc;
```

```text
     job      |  status  | hours_ago |   took
--------------+----------+-----------+----------
 cleanup      | started  |         1 |
 nightly-sync | finished |         2 | 00:00:35
```

**Jobs with no finished run in the last 24 hours** (the alert query):

```sql
select j.job
from (select distinct job from job_audit) j
where not exists (
  select 1 from job_audit a
  where a.job = j.job and a.status = 'finished' and a.started_at > now() - interval '24 hours');
```

```text
   job
---------
 cleanup
```

**Runs that started and never ended**, older than 30 minutes:

```sql
select job, status, round(extract(epoch from now() - started_at) / 60) as minutes_ago
from job_audit
where status = 'started' and started_at < now() - interval '30 minutes';
```

```text
   job   | status  | minutes_ago
---------+---------+-------------
 cleanup | started |          60
```

**Totals from the JSON counts:**

```sql
select job, sum((result_summary->>'inserted')::int) as inserted, count(*) as runs
from job_audit where status = 'finished' group by job;
```

```text
     job      | inserted | runs
--------------+----------+------
 nightly-sync |      118 |    2
```

![The latest run of each job comes from distinct on job. Jobs without a finished run in 24 hours come from a not exists query. Runs that started and never ended come from a status filter. Totals come from summing the numbers in the JSON summary.](/images/postgres-job-audit-table-scheduled-jobs/four-questions.svg)

*Picture 2: four queries answer the questions that logs cannot.*

## Why it is worth the table

- The second query is an alert that does not depend on a log pattern. It also catches the job that never started, which
  no log line can.
- A `started` row without a finish is a crash or a hang, and the third query finds it.
- Zero is a result too. The second run of `nightly-sync` above inserted 0 rows, and the row proves that the job ran and
  found nothing. Without it, "nothing happened" and "it did not run" look the same.
- Do not put secrets, personal data or whole payloads in `error_message` or the summary. Counts and short messages are
  enough.
