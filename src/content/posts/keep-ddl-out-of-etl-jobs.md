---
title: "Keep DDL out of your ETL jobs and let them fail loudly"
description: "An opinion: ETL jobs should write data, not create or alter tables. Give the job a role without DDL rights and a missing column becomes an error, not drift."
pubDate: 2027-01-09T08:00:00+05:30
tags: ["etl", "postgresql", "architecture"]
---

> **How I checked this:** An opinion, with one test: the permission test ran on PostgreSQL 16 in Docker. The diagrams are simplified pictures of what I measured.

**Short answer:** Give an ETL job a database role without DDL rights. A missing column then fails with `column ... does not exist`, and `CREATE TABLE` fails with `permission denied for schema public`, instead of the job quietly changing the schema.

Many data tools can create the target table for you. A Spark or Glue job reads a file, infers the columns and writes
the table if it does not exist. It is convenient in a prototype. I think it is a mistake in a system that other people
depend on, and this is my argument.

This is an opinion post. The only measured part is the last section, where I checked what a database does when the job
has no right to change the schema.

## Words to know first

- **ETL job:** a program that extracts data, transforms it and loads it into a database.
- **DDL and DML:** DDL statements change the structure (`CREATE TABLE`, `ALTER TABLE`). DML statements change the rows (`INSERT`, `UPDATE`).
- **Role:** a database account with its own permissions.
- **Schema drift:** the real tables slowly stop matching what the team thinks they are.

![Left: the job creates tables itself, the types are guessed from the data, nobody reviews the change and the tables drift. Right: a migration role changes the tables after a pull request review, and the job role only reads and writes rows, so a missing column is an error.](/images/keep-ddl-out-of-etl-jobs/who-owns-the-schema.svg)

*Picture 1: two owners of the schema, only one of them is reviewed.*

## Why I do not want the job to own the schema

- **Two owners.** If migrations create the table and the job also creates it when missing, there are two definitions
  and nobody knows which one is real. They agree until the day they do not.
- **Types are guessed.** A table created from the data has the types that the tool inferred from the first file, not
  the ones that someone chose and reviewed.
- **No review.** A migration goes through a pull request. A table that appears at 3 in the morning does not.
- **Silent repair.** The job that quietly creates what it needs also hides the real problem: the migration did not run
  in this environment, or ran in the wrong one.

The rule that I follow is short. The schema belongs to the migration tool (Flyway in my projects). The job writes
rows. If the table or a column is missing, the job stops and says so.

## Make it impossible, not just discouraged

A convention is easy to break. A missing permission is not. I tested this on PostgreSQL 16. The table `orders` belongs
to `postgres`, and a role `etl` can log in, use the schema and `SELECT`, `INSERT` and `UPDATE` on that one table:

```sql
create role etl login password '...';
grant usage on schema public to etl;
grant select, insert, update on orders to etl;
```

What the `etl` role got. I ran each statement on its own and lined up the statement and the answer here:

```text
insert into orders values (1, 'a');                   INSERT 0 1
insert into orders (id, extra) values (2, 'b');       ERROR:  column "extra" of relation "orders" does not exist
create table orders_copy (id int);                    ERROR:  permission denied for schema public
alter table orders add column extra text;             ERROR:  must be owner of table orders
```

Normal work succeeds. A column that the migration has not added yet fails with a clear message. The job cannot create
or alter anything, even if a library tries to. The error names the column, so the person who reads the job's log knows
what to fix and where.

![Inserting a row into the existing table worked. Inserting into a column that does not exist failed with column does not exist. Creating a table failed with permission denied for schema public. Altering the table failed with must be owner of table orders.](/images/keep-ddl-out-of-etl-jobs/what-the-etl-role-got.svg)

*Picture 2: the results of the permission test on PostgreSQL 16.*

## When I would allow it

- A scratch or staging schema, owned by the job, where the tables are temporary. Give the role `CREATE` on that schema
  only, and keep it away from the real one.
- A throwaway prototype that is deleted next week.

## Takeaways

- A loud failure at the first run is cheaper than a silent difference that you find three months later.
- Separate the roles: one that changes the schema (migrations) and one that changes data (jobs).
- If a library offers "create the table if it is missing", ask who is going to review that table.
