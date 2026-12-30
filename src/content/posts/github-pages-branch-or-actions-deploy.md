---
title: "Publishing on GitHub Pages: deploy from a branch or from Actions"
description: "Two of my sites use the two GitHub Pages publishing modes. What each mode runs, what it costs, where it surprised me, and how I choose for a new site."
pubDate: 2027-02-03T08:00:00+05:30
tags: ["github-pages", "github-actions", "ci-cd"]
---

> **How I checked this:** Two live sites, both mine. The GreenTick website publishes from a branch and this blog publishes from a GitHub Actions workflow. Settings come from the Pages REST API, timings from the workflow runs of 27 to 30 December 2026, and headers from `curl` against the live sites. GitHub's rules are quoted from the GitHub Pages documentation.

**Short answer:** If your repository already holds the finished files (hand-written HTML, CSS and images), publish from a branch: there is no workflow to own. Once you need a build step, a deploy that waits for checks, or publishing on a schedule, write an Actions workflow. Both modes end on the same CDN with the same limits. What differs is who runs the build, what starts it, and where the custom domain is set.

## The two sites

|                          | GreenTick website                                                            | This blog                              |
| ------------------------ | ---------------------------------------------------------------------------- | -------------------------------------- |
| Repository               | `shrikrishnan/greentick-site`                                                | `shrikrishnan/blogs.shrikrishnan.me`   |
| Pages `build_type` (API) | `legacy` = deploy from a branch                                              | `workflow` = GitHub Actions            |
| Source                   | `main`, folder `/`                                                           | `.github/workflows/deploy.yml`         |
| Content                  | 9 files: one `index.html` (10 KB, no `<script>`), `style.css` (5 KB), images | Markdown posts built by Astro          |
| Push to live             | 53 s (build 25 s, deploy 8 s)                                                | 56 to 69 s per run, 8 runs             |
| Starts on                | push to `main`                                                               | push to `main`, daily schedule, manual |
| Custom domain            | `CNAME` file in the branch                                                   | repository setting only                |

![Top: a push to main starts GitHub's own workflow, which runs Jekyll and publishes. Bottom: a push or a schedule starts my workflow, with a build job and a deploy job in the github-pages environment. Both end on the same CDN.](/images/github-pages-branch-or-actions-deploy/two-pipelines.svg)

*Picture 1: both modes run on GitHub Actions. The difference is whose workflow it is.*

## Mode 1: deploy from a branch

You choose a branch and a folder (`/` or `/docs`) in **Settings → Pages**. On every push, GitHub runs its own workflow,
"pages build and deployment". It does not appear in your `.github/workflows` folder, but its runs show up in the
Actions tab. For the GreenTick site the jobs were:

```text
build                 Pull ghcr.io/actions/jekyll-build-pages / Checkout / Build with Jekyll / Upload artifact   25 s
deploy                Deploy to GitHub Pages                                                                      8 s
report-build-status   Report Build Status
```

Things to know before you rely on it:

- **Jekyll runs even on plain HTML.** My site has no Jekyll files, yet Jekyll processed it. That is harmless here, but
  Jekyll leaves out files and folders whose names start with `_`, and it takes time. A file named `.nojekyll` in the
  publishing folder turns the processing off. Add it to any site that is not a Jekyll site.
- **Setting the custom domain writes to your branch.** The docs: "If you are publishing your site from a branch, this
  will create a commit that adds a `CNAME` file directly to the root of your source branch." Pull before your next
  push, or your next push will conflict with that commit. If a generator rebuilds the folder, make sure it keeps
  the file.
- **Pushes made with `GITHUB_TOKEN` do not publish.** The docs: "Commits pushed by a GitHub Actions workflow that uses
  the `GITHUB_TOKEN` do not trigger a GitHub Pages build." It is the same rule that kept
  [my release workflow from running](/posts/github-token-events-do-not-trigger-workflows/).
- **A soft limit of 10 builds per hour**, which the docs say does not apply to custom workflows.
- **A re-run builds the branch as it is now**, not the commit of the run you re-ran.

## Mode 2: your own GitHub Actions workflow

Set **Source** to "GitHub Actions" and the site is whatever artifact your workflow uploads. This is the blog's
workflow, trimmed to the parts that matter:

```yaml
on:
  push:
    branches: [main]
  schedule:
    - cron: "35 2 * * *"   # 08:05 India time
  workflow_dispatch:

permissions:
  contents: read
  pages: write      # allows the deployment to Pages
  id-token: write   # OIDC token that deploy-pages uses to prove the run's identity

concurrency:
  group: pages
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: withastro/action@v6     # install, astro build, upload-pages-artifact
  deploy:
    needs: build
    runs-on: ubuntu-latest
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    steps:
      - id: deployment
        uses: actions/deploy-pages@v5
```

Design points, and why they are there:

- **Build and deploy are separate jobs, and only the deploy job uses the `github-pages` environment.** The docs
  recommend a deployment protection rule so that only the default branch can deploy. The blog has one:
  `deployment_branch_policy` allows `main` only. A run from another branch can build, but it cannot publish. The
  permissions above apply to the whole workflow. If you want to be strict, move `pages: write` and
  `id-token: write` down to the deploy job.
- **No secrets.** `deploy-pages` proves the run's identity with a short-lived OIDC token (`id-token: write`). There is
  no stored deploy key that could leak.
- **Concurrency group `pages`.** Two quick merges do not race, and the newer run replaces the older one.
- **The `CNAME` file is ignored.** The docs: "If you are publishing from a custom GitHub Actions workflow, no `CNAME`
  file is created, and any existing `CNAME` file is ignored and is not required." The blog still has
  `public/CNAME`, but it is only a note to the reader. The domain that counts is the one in the repository
  settings, or the `cname` field of `PUT /repos/{owner}/{repo}/pages`. If you move a site from branch mode to a
  workflow, set the domain in the settings again; do not assume the file carries it over.

## Scheduled publishing, and what the schedule really does

The blog shows a post only once its date has passed. The check runs at build time:

```ts
// src/lib/posts.ts (shortened)
const now = import.meta.env.PROD ? new Date() : null;
const posts = await getCollection("posts", ({ data }) =>
  now ? !data.draft && data.pubDate.valueOf() <= now.valueOf() : true,
);
```

A static site has no server to make that decision when someone visits, so something has to rebuild the site after
the date passes. That is the daily `schedule`. I merge a week of posts at once, and each one appears on its day.

The schedule asks for 02:35 UTC (08:05 in India). Here is when the scheduled runs actually started:

| Day (Dec 2026) | Asked for | Started (UTC) | Late by    |
| -------------- | --------- | ------------- | ---------- |
| 27             | 02:35     | 09:22         | 6 h 47 min |
| 28             | 02:35     | 10:17         | 7 h 42 min |
| 29             | 02:35     | 09:58         | 7 h 23 min |
| 30             | 02:35     | 09:49         | 7 h 14 min |

So a post dated 08:00 in India really appears between about 15:00 and 15:50 India time. GitHub documents that
scheduled runs can be delayed under load (I wrote about that in
[Scheduled GitHub Actions: UTC, delays and the 60-day switch-off](/posts/github-actions-schedule-utc-delays-60-days/)),
but a delay of seven hours, four days in a row, is more than I expected. If the time of day matters to you, plan for
it:

- add a second `cron` a few hours later as a backup (an extra build costs about a minute and changes nothing if no new
  post is due), or
- start the build from outside with `repository_dispatch` or `workflow_dispatch` from a scheduler you control.

For a personal blog I accept the delay. For a product launch I would not use the schedule.

## What neither mode changes

Both modes publish to the same Pages edge, so these apply to both:

- **Caching:** every response had `Cache-Control: max-age=600`. You cannot change it. After a deploy, a visitor can
  see the old page for up to 10 minutes.
- **No custom response headers.** Pages has no setting for headers such as `Content-Security-Policy`. Use a
  `<meta http-equiv="Content-Security-Policy">` tag for what a meta tag supports, and keep pages free of third-party
  scripts. The GreenTick page has no `<script>` tag at all, so there is nothing to protect.
- **404 page:** Pages serves your `404.html` if you have one. The blog has one from Astro. The GreenTick site has
  none, so a wrong URL shows GitHub's generic 404 page. That is a small fix to make.
- **Limits from the docs:** published site at most 1 GB, deployment timeout 10 minutes, soft bandwidth limit 100 GB
  per month. Pages is not meant to run a business or handle sensitive transactions such as passwords or card numbers.
- **Public output:** the docs warn that the site is public on the internet even when the repository is private (if
  your plan allows Pages for private repositories). Do not publish a folder that holds anything you would not post
  on a notice board.

## How I choose for a new site

| Question                                                              | Branch                             | Actions workflow                   |
| --------------------------------------------------------------------- | ---------------------------------- | ---------------------------------- |
| Are the files already final (HTML, CSS, images)?                      | ✓ simplest                         | works too                          |
| Is there a build step other than Jekyll (Astro, Vite, Hugo, Angular)? | build output would need committing | ✓                                  |
| Must tests or link checks pass before publishing?                     | no gate                            | ✓ add a job before `deploy`        |
| Does content go live on a date?                                       | no                                 | ✓ schedule plus a date filter      |
| Who maintains the workflow?                                           | GitHub                             | you (action versions, permissions) |
| Where is the custom domain set?                                       | `CNAME` file, written by GitHub    | repository settings only           |

The GreenTick site is one page that changes when an extension gets a release, so the branch mode is right: nothing
to maintain. The blog has a build step, a schema check on every post and posts that go live on a date, so it needs a
workflow.

## Checklist for a plain static site on Pages

1. Put `index.html` at the root of the publishing folder, with `<title>`, `<meta name="description">` and Open Graph
   tags (`og:title`, `og:description`, `og:image`, `og:url`) so links look right when shared.
2. Add `.nojekyll` unless you use Jekyll on purpose.
3. Add a `404.html`.
4. Set the custom domain in the settings before you create the DNS record. The
   [previous post](/posts/github-pages-custom-domain-cname-routing/) has the details.
5. Enforce HTTPS once the certificate state is `approved`.
6. When you check a change, remember the 10-minute cache.
