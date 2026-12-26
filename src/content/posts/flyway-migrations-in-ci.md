---
title: "Flyway migrations in CI: naming and ordering checks"
description: "A small script that fails a pull request when a migration is edited, badly named or older than the latest on main. Tested against five cases."
pubDate: 2027-01-10T08:00:00+05:30
tags: ["flyway", "postgresql", "ci-cd"]
---

> **How I checked this:** Tested. The script ran against five cases in a throwaway Git repository. The pipeline snippet was not run. The diagrams are simplified pictures of what I measured.

**Short answer:** Check three things in CI: no existing migration is changed, new file names match your pattern, and every new version is greater than the latest one on the main branch. A short Python script does it with `git` only.

On a team with many branches, two people pick the next migration number on the same day. Flyway reports it when the
second one runs, on a shared database, after the merge. That is the wrong place and the wrong time. The check below
runs on the pull request instead.

It follows from [Never edit an applied Flyway migration](/posts/never-edit-an-applied-flyway-migration/), which shows
the two Flyway errors that it prevents: a checksum mismatch and a migration that is older than one already applied.

## Words to know first

- **CI (continuous integration):** automatic checks that run on every pull request.
- **Pull request:** a proposal to merge your branch into the main branch.
- **Base branch:** the branch that you merge into, usually `main`.
- **Migration version:** the number in the file name. New files must have higher numbers than the ones that Flyway already applied.

![A pull request is opened. CI runs a short Python script that checks four rules: no existing migration is changed, new names match the pattern, new versions are newer than the main branch, and no version is used twice. A failure blocks the merge.](/images/flyway-migrations-in-ci/ci-check.svg)

*Picture 1: four rules, checked before the merge.*

## The rules

A migration file name here looks like `V20261110001__PROJ-123_add_index.sql`: the letter `V`, a version made from the
date and a counter (`yyyymmdd` plus three digits), two underscores, a ticket key, and a description in snake case. The
date-based version gives a sort order that also tells you roughly when it was written. The check enforces four rules:

1. An existing migration is never changed, renamed or deleted.
2. A new file must match the naming pattern.
3. The version of a new file is greater than the latest version on the main branch.
4. Two new files in the same pull request cannot share a version.

## The script

It compares the pull request with the base branch, using `git` only, so it needs nothing installed besides Python:

```python
#!/usr/bin/env python3
"""Fail the build when a pull request breaks the Flyway rules."""
import re
import subprocess
import sys

BASE = sys.argv[1] if len(sys.argv) > 1 else "origin/main"
FOLDER = sys.argv[2] if len(sys.argv) > 2 else "db/migration"
NAME = re.compile(r"^V(?P<version>\d{11})__(?P<ticket>[A-Z][A-Z0-9]+-\d+)_[a-z0-9_]+\.sql$")


def git(*args):
    return subprocess.run(["git", *args], check=True, capture_output=True, text=True).stdout


def version_of(path):
    match = NAME.match(path.rsplit("/", 1)[-1])
    return int(match.group("version")) if match else None


errors = []
added, touched = [], []
for line in git("diff", "--name-status", "--no-renames", f"{BASE}...HEAD", "--", FOLDER).splitlines():
    status, path = line.split("\t", 1)
    (added if status == "A" else touched).append(path)

for path in touched:
    errors.append(f"{path}: an existing migration was changed or removed; add a new migration instead")

on_base = git("ls-tree", "-r", "--name-only", BASE, "--", FOLDER).splitlines()
latest = max((v for v in map(version_of, on_base) if v is not None), default=0)

seen = set()
for path in added:
    version = version_of(path)
    if version is None:
        errors.append(f"{path}: name must look like V<yyyymmdd><nnn>__<TICKET>_<snake_case>.sql")
    elif version <= latest:
        errors.append(f"{path}: version {version} is not newer than the latest on {BASE} ({latest}); rename it")
    elif version in seen:
        errors.append(f"{path}: version {version} is used twice in this pull request")
    else:
        seen.add(version)

if errors:
    print("\n".join(errors))
    sys.exit(1)
print(f"OK: {len(added)} new migration(s), all newer than {latest}")
```

## Does it work?

I built a throwaway Git repository with two migrations on `main` (`V20261101001` and `V20261105001`), then made one
branch per case and ran the script with `main` as the base:

| Change on the branch                          | Exit code | Message                                                                           |
| --------------------------------------------- | --------- | --------------------------------------------------------------------------------- |
| new `V20261110001__PROJ-3_add_index.sql`      | 0         | `OK: 1 new migration(s), all newer than 20261105001`                              |
| edit `V20261101001__PROJ-1_create_orders.sql` | 1         | an existing migration was changed or removed; add a new migration instead         |
| new `V20261102001__PROJ-4_add_status.sql`     | 1         | version 20261102001 is not newer than the latest on main (20261105001); rename it |
| new `V20261111001__add_thing.sql`             | 1         | name must look like `V<yyyymmdd><nnn>__<TICKET>_<snake_case>.sql`                 |
| two new files with version `20261112001`      | 1         | version 20261112001 is used twice in this pull request                            |

![A new file with a newer version passed with exit code 0. Editing an existing migration, adding an older version, using a bad name and using the same version twice all failed with exit code 1.](/images/flyway-migrations-in-ci/five-test-cases.svg)

*Picture 2: what the script said in my throwaway repository.*

## Running it in the pipeline

The script needs the history of the base branch, so the checkout must be complete:

```yaml
jobs:
  migration-check:
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0
      - run: python3 scripts/check_migrations.py "origin/${{ github.base_ref }}"
```

## What it does not catch

- **Two open pull requests with different versions.** Each passes on its own. After the first one merges, the second
  may be older than the latest on main. It only fails if the check runs again, so turn on "require branches to be up to
  date before merging", or re-run the check after the merge.
- **A migration that is valid and wrong.** Names and order are mechanical. Whether the SQL is safe on a large table is a
  review question. The earlier post on [lock behaviour](/posts/postgres-pg-blocking-pids-migration-locks/) is where I
  start for that.
- **`outOfOrder=true` in an environment.** Keep it off. If it is on somewhere, this check gives a false sense of
  safety.

## Review checklist for a migration pull request

- The new file is the only change in the migration folder.
- The version is newer than everything on main, and the ticket key is correct.
- It can run twice without damage, or it is clearly a one-time change.
- On a big table, it uses a lock timeout and does not rewrite the whole table.
- There is a note about how to roll forward if it fails. Plan to fix a bad migration with a new one.
