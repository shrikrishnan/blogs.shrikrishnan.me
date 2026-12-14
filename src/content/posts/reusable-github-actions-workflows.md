---
title: "Reusable GitHub Actions workflows for many services"
description: "How to design shared GitHub Actions workflows so dozens of repositories get the same build, test, scan and deploy steps."
pubDate: 2026-12-14
tags: ["github-actions", "ci-cd"]
draft: true
---

Draft outline.

## The problem with copy-pasted pipelines

- Drift, fixes applied in one place only.

## Designing a reusable workflow

- `workflow_call`, inputs, secrets and outputs.
- Versioning: pin callers to a tag, not to a branch.

## What to put in a shared workflow

- Build and unit tests.
- Code quality and security scans.
- Container image build and deploy.
- Scheduled reports.

## Rolling out to many repositories

- Caller template, how to roll a new version out, how to see who is on which version.

## Lessons

- What I would do differently.
