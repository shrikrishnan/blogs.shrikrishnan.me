---
title: "Moving a Spring Jersey service to Quarkus: what changed"
description: "A step-by-step account of moving a Spring Jersey REST service to Quarkus, with startup time and memory measured before and after."
pubDate: 2026-12-14
tags: ["java", "quarkus", "migration"]
draft: true
---

Draft outline. Use a small sample service so every number can be reproduced.

## Why move

- What was slow or expensive with the old stack.

## The starting point

- Sample service, endpoints, dependencies, how it is built and run.

## The migration steps

- Dependencies and the BOM.
- Configuration and profiles.
- Dependency injection: Spring beans to CDI.
- REST resources: Jersey to Quarkus REST.
- Persistence and Flyway.
- Tests.

## Measuring

- How startup time and memory were measured, on which machine, how many runs.

## Gotchas

- What broke, and how it was fixed.

## Result

- Before and after table.
