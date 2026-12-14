---
title: "Reusable GitHub Actions workflows for many services"
description: "How to design shared GitHub Actions workflows so dozens of repositories get the same build, test, scan and deploy steps."
pubDate: 2026-12-14T21:45:00+05:30
tags: ["github-actions", "ci-cd"]
---

When you own one service, a copy of the pipeline in its repository is fine. When you own twenty, the copies drift: a fix
lands in one repository, an action version stays old in another, and nobody can say which pipeline is the right one. A
reusable workflow keeps the pipeline in one place and lets every repository call it. This post shows the design, a small
example that I linted, and the traps to avoid when you roll it out.

## The problem with copy-pasted pipelines

- A fix or an action upgrade becomes one pull request per repository.
- The copies drift, so "CI is green" means something different in each repository.
- Nobody reviews twenty near-identical files, so mistakes survive.

The example below makes the size difference concrete. The shared workflow is 40 lines and the caller is 15. If twenty
repositories each carried their own copy of the 40-line workflow, that is 800 lines of YAML to keep in sync. With a
shared workflow it is 40 lines once plus 15 lines per caller, 340 in total. A real pipeline has more steps than this
sample, so the gap is bigger. The larger gain is that the next fix is one change.

## Designing a reusable workflow

A workflow becomes reusable when its `on:` block includes `workflow_call`. Inputs, secrets and outputs are the
interface between the caller and the called workflow. This one builds and tests a Maven project:

```yaml
name: Java CI

on:
  workflow_call:
    inputs:
      java-version:
        description: "JDK version"
        type: string
        default: "21"
      maven-args:
        description: "Extra arguments for mvn verify"
        type: string
        default: ""
    outputs:
      version:
        description: "Project version from the POM"
        value: ${{ jobs.build.outputs.version }}

permissions:
  contents: read

jobs:
  build:
    runs-on: ubuntu-latest
    outputs:
      version: ${{ steps.version.outputs.version }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-java@v5
        with:
          distribution: temurin
          java-version: ${{ inputs.java-version }}
          cache: maven
      - name: Build and test
        env:
          EXTRA_ARGS: ${{ inputs.maven-args }}
        run: mvn -B verify $EXTRA_ARGS
      - name: Read the project version
        id: version
        run: echo "version=$(mvn -q -DforceStdout help:evaluate -Dexpression=project.version)" >> "$GITHUB_OUTPUT"
```

A few things in that file are deliberate:

- Inputs are typed (`string`, `boolean` or `number`) and have defaults, so most callers pass very little.
- An output takes two hops: the step output maps to a job output, and the job output maps to the workflow output under
  `workflow_call`.
- The input reaches the shell through `env` instead of being written into the `run` line. That avoids quoting problems
  and shell injection.
- Secrets are declared under `on.workflow_call.secrets` and passed by name. Between repositories of the same
  organization, `secrets: inherit` passes all of them.
- `permissions` is set at the top. The `GITHUB_TOKEN` permissions that a called workflow receives can be kept or
  reduced, never raised.

The caller is short:

```yaml
name: CI

on:
  pull_request:
  push:
    branches: [main]

permissions:
  contents: read

jobs:
  ci:
    uses: my-org/shared-workflows/.github/workflows/java-ci.yml@v1
    with:
      java-version: "21"

  report:
    needs: ci
    runs-on: ubuntu-latest
    steps:
      - run: echo "Built ${{ needs.ci.outputs.version }}"
```

A job that calls a reusable workflow uses `uses:` instead of `steps:`, and only a short list of keywords is allowed on
it, such as `with`, `secrets`, `needs`, `if`, `strategy` and `permissions`. The called jobs run on the caller's
runners, and the caller is billed for them. They are separate jobs from the caller's own jobs, so share files with
artifacts and values with outputs.

## What to put in a shared workflow

One file per concern, so callers can pick and chain what they need with `needs`:

- Build and unit tests (the example above).
- Code quality and security scans.
- Container image build and deploy.
- Scheduled reports, such as dependency or coverage checks.

For a deploy workflow, set `environment:` on the job inside the called workflow. The job that calls it cannot use
`environment`. The caller still has to pass the environment's secrets, by name or with `secrets: inherit`. If a workflow
grows a long list of inputs, split it.

## Versioning and rolling out

Callers reference the workflow with a ref: `...java-ci.yml@v1`. The ref can be a SHA, a tag or a branch, and a SHA is the
safest. A scheme that works well:

- Publish release tags such as `v1.4.0`, and move a major tag (`v1`) for compatible changes.
- Use a new major tag (`v2`) for anything that breaks callers.
- Remember that a moving tag changes every caller at once, so a release is a deployment. Re-running all jobs of a run
  picks up the tag again, while re-running only the failed jobs reuses the commit of the first attempt.

Dependabot can open the upgrade pull requests for you. Its `github-actions` ecosystem keeps both the actions and the
reusable workflows in your workflow files up to date:

```yaml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
```

To test a change before you tag it, keep a demo caller in the shared repository that calls the workflow by relative
path (`uses: ./.github/workflows/java-ci.yml`) and runs on every pull request. I used [actionlint](https://github.com/rhysd/actionlint)
on the example: both files pass, and when I renamed the input to `jdk` in a local caller, it reported the undefined
input. It can only check that local form. A cross-repository reference cannot be type checked, which is why the demo
caller is worth having.

To see who is on which version, search for the ref. The GitHub CLI can do it:

```bash
gh search code "java-ci.yml@v1" --owner my-org
```

Code search is a first look and not a ledger, so use it to find callers and then open the files.

## Traps

- **Secrets are not passed automatically.** Name them in the caller, or use `secrets: inherit` inside the same
  organization or enterprise.
- **Workflow-level `env` does not reach the called workflow.** Pass inputs, or use organization and repository variables
  through the `vars` context.
- **Renaming breaks every caller.** GitHub does not redirect reusable workflows, so renaming the shared repository or the
  workflow file fails every caller.
- **Private shared repositories need access.** Allow the caller repositories in the shared repository's Actions
  settings, and make sure the callers are allowed to use reusable workflows.
- **Concurrency groups can cancel the caller.** The called workflow sees the caller's name in `github.workflow`. Using
  that value as the same group in both, with `cancel-in-progress: true`, cancels the run that is already going.
- **Limits.** Nesting stops at ten levels, a workflow file can call at most 50 unique reusable workflows, and the files
  must sit directly in `.github/workflows`.

## Lessons

- Treat inputs like an API: few, typed and with defaults. Add inputs freely, but do not rename or remove one without a
  new major version.
- Keep the caller readable. Someone new should see what runs from `ci.yml` alone, so name the jobs well.
- Pin the actions inside the shared workflow and upgrade them there, once.
- Start with two or three repositories before you standardize everything.
- Document every workflow's inputs, outputs and an example caller in the README of the shared repository.
- Decide the versioning scheme before the first caller exists.
