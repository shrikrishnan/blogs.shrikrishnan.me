---
title: "Why this blog runs on Astro, and where the posts live"
description: "Why I picked Astro for this blog: Markdown files in Git, a checked front matter schema, no JavaScript files, and a deploy that is a merge to main."
pubDate: 2026-12-14T21:30:00+05:30
tags: ["astro", "blogging", "meta"]
---

This is the first real post, so it starts with the blog itself: what I wanted from it, why I built it on
[Astro](https://astro.build/), and where the content is stored. I want to write something I learned almost every day, so
the setup has to stay out of the way.

## What I wanted

- Posts are plain Markdown files I can edit in my editor, with full version history.
- Publishing is a merge to `main`. No admin screen, no database, no server to patch.
- Fast pages with almost no JavaScript, an RSS feed and a sitemap.
- Free hosting on GitHub Pages, under my own domain.
- The same look and feel as my [main site](https://shrikrishnan.me/).

## Why Astro fits

Astro builds static HTML by default and sends no JavaScript unless a component asks for it. For a blog, that is the
right default. Three more things decided it:

- **Content collections.** Astro loads a folder of Markdown files and checks each file's front matter against a schema
  when it builds.
- **Small official integrations.** `@astrojs/rss` writes the feed and `@astrojs/sitemap` writes the sitemap. Together
  with `astro` itself, that is the whole dependency list I wrote by hand: three packages.
- **Code highlighting built in.** Shiki highlights code at build time, with a light and a dark theme, so there is no
  highlighter in the browser.

## Where the data lives

There is no database. Every post is one Markdown file in the repository, and the file name becomes the URL:

```text
src/content/posts/
  welcome.md                      ->  /posts/welcome/
  why-this-blog-runs-on-astro.md  ->  /posts/why-this-blog-runs-on-astro/
```

The top of each file is front matter, and the schema in `src/content.config.ts` decides what is allowed:

```ts
schema: z.object({
  title: z.string().max(70),
  description: z.string().min(50).max(170),
  pubDate: z.coerce.date(),
  updatedDate: z.coerce.date().optional(),
  tags: z.array(z.string().regex(/^[a-z0-9-]+$/)).default([]),
  draft: z.boolean().default(false),
}),
```

A title that is too long, a description that is too short or a tag with a capital letter fails the build, so I find
the mistake on my machine and not on the live site. `draft: true` shows a post in `npm run dev` and leaves it out of
the production build and the RSS feed.

Git is the storage layer and the backup. The history shows every edit, a clone is a full copy of the blog, and the
repository on GitHub is the second copy.

## How a post goes live

1. Write or edit a file under `src/content/posts/`.
2. Open a pull request and merge it to `main`.
3. A GitHub Actions workflow builds the site with the official `withastro/action` and deploys it with
   `actions/deploy-pages`. The repository's Pages source is set to GitHub Actions, and the domain comes from
   `public/CNAME`.

## The numbers, and how I measured them

I ran `npm run build` when the blog had one post, then listed the `dist/` folder:

| What             | Result                                                            |
| ---------------- | ----------------------------------------------------------------- |
| Pages built      | 5 (home, 404, the post, the tag index and one tag page)           |
| Build time       | 4.3 s reported by Astro, about 9 s from the command to the prompt |
| Files in `dist/` | 16, 404 KB in total                                               |
| Of that, images  | 370 KB in 4 PNG files (the share image and the icons)             |
| HTML             | 23 KB for all five pages                                          |
| CSS              | one file, 4.8 KB                                                  |
| JavaScript files | 0                                                                 |
| The welcome post | 7.1 KB of HTML, 2.6 KB gzipped                                    |

There are no `.js` files. The only scripts are three small inline ones: the theme switch that runs before first paint,
the theme button, and the structured data for search engines. This is a tiny site, so expect the numbers to grow with
the posts. The shape should stay the same.

## One gotcha: Rollup on locked-down Windows

On one of my Windows machines, an application-control policy blocks the native Rollup module that Vite uses, and the
build fails. The fix is to swap in the WebAssembly build of Rollup in `package.json`:

```json
"overrides": {
  "rollup": "npm:@rollup/wasm-node@^4"
}
```

The output is the same and the build is only slightly slower. If `npm run build` fails on a Windows machine with a
message about loading a native module, try this first.

## Trade-offs

- It needs a Node toolchain (Node 22.12 or newer for Astro 6), where a hand-written HTML site needs nothing.
- Astro releases often, so I expect to do regular upgrades.
- There are no comments or built-in search. For notes to my future self, that is fine.

## What comes next

The plan is short notes on things I learn, written the day I learn them: the command, the error, the fix and one line
on why it matters. Each one is a Markdown file with the tag `til`, so the tag page doubles as a searchable list. The
repository has a small script that creates the draft with valid front matter, so starting a post takes a few seconds.
