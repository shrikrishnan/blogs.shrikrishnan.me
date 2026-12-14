---
title: "Flyway migrations in CI: naming rules and the out-of-order trap"
description: "How to check Flyway migration names and ordering in CI, and why out-of-order migrations bite teams that work on many branches."
pubDate: 2026-12-14
tags: ["flyway", "postgresql", "ci-cd"]
draft: true
---

Draft outline.

## Why migrations break on busy teams

- Many branches, one schema history.

## Naming conventions that prevent clashes

- Version format, ticket key, description.

## Checking names and order in CI

- A small test that fails the build on a bad name or an old version number.

## The out-of-order trap

- What the setting does, and why leaving it off is usually right.

## Practical advice

- Review checklist for a migration pull request.
