---
title: "pg_isready says ready, but the init script is still running"
description: "In the official Postgres image, pg_isready over the socket succeeds while init scripts still run. Measured: about 2.5 s over the socket, 6.7 s over TCP."
pubDate: 2027-01-24T08:00:00+05:30
tags: ["postgresql", "docker", "testing"]
---

> **How I checked this:** Tested twice with the `postgres:16-alpine` image. The explanation of why it happens is my reading of the image entrypoint, not a test. The diagrams are simplified pictures of what I measured.

**Short answer:** In the official `postgres` image, `pg_isready` over the Unix socket succeeds while the init scripts still run. Use `pg_isready -h 127.0.0.1` so that the check goes through TCP.

For my experiments I start a throwaway PostgreSQL in Docker and wait until it is ready. The obvious wait is
`pg_isready`. It has a trap: in the official image it can say "ready" before the init scripts have finished, so a script
that needs the objects from them can run too early. I measured it.

## Words to know first

- **Container:** a ready-to-run package of a program, started with Docker.
- **Init script:** a script that the Postgres image runs once, on the first start, to set up the database.
- **Unix socket and TCP:** two ways to connect. A socket is a local door on the same machine. TCP is the network way that most clients use.
- **Health check:** a command that tells whether the program is ready for work.

![At 0 seconds the container starts. At about 2.5 seconds a temporary server is up and the socket check already says ready. The init script keeps running until about 6.7 seconds. Then the real server listens on TCP and the TCP check says ready.](/images/pg-isready-before-init-scripts-finish/timeline.svg)

*Picture 1: the times are from my two runs, 2.5 s and 6.7 s.*

## The experiment

An official `postgres:16-alpine` container with one init script mounted at `/docker-entrypoint-initdb.d/`. The script
sleeps for 4 seconds and then creates a table, to stand for a real init script that takes time:

```sql
select pg_sleep(4);
create table ready_marker (id int);
```

A loop started a stopwatch, started the container, and polled three checks until each had succeeded once:

- `pg_isready -U postgres` inside the container (it uses the Unix socket).
- `pg_isready -h 127.0.0.1 -U postgres` (it uses TCP).
- a query that asks whether the table from the init script exists.

I ran the loop twice:

```text
run 1: pg_isready (socket) first OK at 2.5 s | pg_isready -h 127.0.0.1 first OK at 6.8 s | table visible at 6.6 s
run 2: pg_isready (socket) first OK at 2.7 s | pg_isready -h 127.0.0.1 first OK at 6.7 s | table visible at 6.9 s
```

The socket check said "ready" about four seconds before the init script was done. The TCP check became true at the same
moment as the table appeared. Each poll takes a moment, so the order of those last two numbers is not reliable.

## Why

My reading of the image's entrypoint script is that it starts a temporary server only to run the init scripts, and that
this server does not listen on the network. It listens on the Unix socket. When the scripts finish, it stops that server
and starts the real one. A check over the socket succeeds as soon as the temporary server is up. A check over TCP has to
wait for the real server. I did not read the script line by line for this post, so treat the explanation as a likely
one. The measured times are the facts.

## The fix

Make the check use TCP:

```bash
docker run -d --name pg -e POSTGRES_PASSWORD=lab \
  --health-cmd "pg_isready -h 127.0.0.1 -U postgres" \
  --health-interval 1s --health-retries 30 \
  postgres:16-alpine
```

With a health check, `docker inspect --format '{{.State.Health.Status}}' pg` reports `healthy` when the check
passes. With Docker Compose, the same command goes in the `healthcheck` of the service, and other services can wait for
it with `depends_on` and `condition: service_healthy`.

![The command pg_isready with no host uses the Unix socket and said ready at about 2.5 seconds, which is too early. The command pg_isready with the host 127.0.0.1 uses TCP and said ready at about 6.7 seconds, when clients can really connect.](/images/pg-isready-before-init-scripts-finish/socket-or-tcp.svg)

*Picture 2: make the check go through the same door as the clients.*

## Takeaways

- A readiness check should go through the same door that the client will use. The clients use TCP, so the check should
  too.
- "It works on my machine" with a `sleep 5` in the script is the same bug with a lucky number.
- Init scripts in that image run only when the data directory is empty, so a container that restarts with its old
  volume does not run them again.
