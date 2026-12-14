---
title: "Terraform for AWS Glue, Athena and the pieces around them"
description: "Defining AWS Glue jobs, Athena and the IAM, network and storage around them in Terraform, with a reusable module layout."
pubDate: 2026-12-14
tags: ["terraform", "aws", "data"]
draft: true
---

Draft outline.

## Why define data jobs in code

- Repeatable environments, reviewable changes.

## Module layout

- One module per concern: storage, IAM, Glue, Athena.
- Environments as thin wrappers.

## A Glue job in Terraform

- Script location, role, arguments, schedule.

## Querying with Athena

- Workgroup, result bucket, a first query.

## Pitfalls

- Permissions, state and naming.
