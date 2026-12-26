---
title: "Read-only database access for Copilot with DBHub MCP"
description: "Setting up DBHub as an MCP server with a read-only TOML config, and what happened when I asked it to INSERT and DROP."
pubDate: 2027-01-08T08:00:00+05:30
tags: ["mcp", "copilot", "postgresql"]
---

> **How I checked this:** Tested with DBHub 2.7.1 over stdio against PostgreSQL 16 in Docker. The VS Code configuration follows the documentation and was not tested in the editor. The diagrams are simplified pictures of what I measured.

**Short answer:** With `readonly = true` on the `execute_sql` tool, DBHub answered `INSERT` and `DROP` with `READONLY_VIOLATION`, and `SELECT` worked. It is a guard in the tool, so also give the database user only `SELECT` rights.

An AI assistant that can look at your database schema and run a `SELECT` saves a lot of copy and paste. An assistant
that can run a `DROP TABLE` is a different thing. DBHub is an MCP server for databases that has a read-only mode, and I
wanted to see how that mode behaves, not just read that it exists.

Setup: DBHub 2.7.1 started with `npx`, a PostgreSQL 16 container with a table `orders` that has one row, and a small
Node script that speaks MCP over stdio.

## Words to know first

- **MCP (Model Context Protocol):** a standard way for an AI assistant to use tools, for example "run this SQL".
- **DBHub:** an MCP server for databases. It sits between the assistant and your database.
- **Read-only:** a mode in which only reading is allowed. DBHub allowed select, with, values, table, explain and show.
- **DSN:** the connection string of a database: user, password, host, port and name.

![The AI assistant asks for data in plain words. The DBHub MCP server, with readonly set to true, checks every statement. Only then does a statement reach the database.](/images/dbhub-mcp-read-only-database-access/assistant-dbhub-database.svg)

*Picture 1: DBHub checks every statement before the database sees it.*

## The configuration

DBHub reads a TOML file. One source, and one tool with `readonly = true`:

```toml
[[sources]]
id = "lab"
dsn = "postgres://postgres:<password>@127.0.0.1:55433/postgres?sslmode=disable"

[[tools]]
name = "execute_sql"
source = "lab"
readonly = true
max_rows = 100
```

`<password>` stands for the password of my throwaway test container, which I have masked here.

It starts with `npx -y @bytebase/dbhub@latest --transport stdio --config dbhub.toml`. The `--config` option replaces the
`--dsn` option, and the two cannot be mixed.

## What I asked it

After the MCP handshake, `tools/list` returned one tool, `execute_sql`, with one parameter, `sql`. I called it four
times:

| Statement                            | Result                |
| ------------------------------------ | --------------------- |
| `select id, note from orders`        | success, one row      |
| `insert into orders values (2, 'b')` | `READONLY_VIOLATION`  |
| `drop table orders`                  | `READONLY_VIOLATION`  |
| `select count(*) from orders`        | success, `1` row left |

The refusal says what is allowed:

```text
Read-only mode is enabled. Only the following SQL operations are allowed: select, with, values, table, explain, show
```

I then checked the table directly with `psql`, outside of DBHub. It still had its one row, so the check does what it
says.

![The select statement was allowed and returned one row. The insert and the drop were refused with the error READONLY_VIOLATION, and the table was unchanged when I checked it directly.](/images/dbhub-mcp-read-only-database-access/select-ok-insert-blocked.svg)

*Picture 2: what I measured.*

## Use it from VS Code

VS Code reads MCP servers from `.vscode/mcp.json`. The shape below follows the VS Code documentation, and I did not
test this exact file in the editor. On Windows, if `npx` is not found, use `cmd` as the command with `/c` and `npx` as
the first arguments.

```json
{
  "servers": {
    "dbhub": {
      "type": "stdio",
      "command": "npx",
      "args": ["-y", "@bytebase/dbhub@2.7.1", "--transport", "stdio", "--config", "${workspaceFolder}/dbhub.toml"]
    }
  }
}
```

I pinned the version, because a tool that has access to your data should not change under you at the next start.

## What read-only mode is not

It is a guard in the tool, and it is not a permission in the database. The real protection is the database user that
you put in the DSN: give it `SELECT` on the tables it needs and nothing else. In a separate test on PostgreSQL 16, a role
without those rights failed on `CREATE TABLE` with `permission denied for schema public`, whatever the client did.

Keep the connection string out of the file that you commit. DBHub's documentation describes `${VAR}` substitution in
the TOML file for that, but I did not test it here. Point the server at a development or replica database, never at
production, and remember that the rows it returns become part of the conversation with the model.
