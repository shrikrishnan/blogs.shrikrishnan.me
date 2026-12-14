# blogs.shrikrishnan.me

Engineering blog of Shrikrishnan Balakrishnan, built with [Astro](https://astro.build/) and published with GitHub Pages at https://blogs.shrikrishnan.me.

## Write a post

The quick way: `npm run new-post -- "Post title" til,java` creates a draft with valid front matter (tags are optional, comma separated). Fill it in, replace the `TODO` description, remove `draft: true`, preview and merge. The build refuses a published post that still has the `TODO` description.

The manual way:

1. Add a Markdown file to `src/content/posts/`. The file name becomes the URL: `my-post.md` is `/posts/my-post/`.
2. Start it with front matter:

   ```yaml
   ---
   title: "Under 70 characters"
   description: "A 50 to 170 character summary, used for search results and link previews."
   pubDate: 2026-12-20
   tags: ["java", "quarkus"]   # lower case, letters, digits and dashes
   draft: true                  # remove or set to false to publish
   ---
   ```

3. Preview with `npm run dev`. Drafts show up while developing and are left out of the production build.
4. Merge to `main`. The workflow in `.github/workflows/deploy.yml` builds the site and deploys it.

## Commands

| Command                                 | What it does                               |
| --------------------------------------- | ------------------------------------------ |
| `npm install`                           | Install dependencies (Node 22.12 or newer) |
| `npm run dev`                           | Dev server at http://localhost:4321        |
| `npm run build`                         | Build to `dist/`                           |
| `npm run preview`                       | Serve the built site                       |
| `npm run new-post -- "Title" tag1,tag2` | Create a draft post                        |

`package.json` replaces Rollup with its WebAssembly build (`overrides.rollup`). Some Windows machines block the native Rollup module with an application-control policy. The WebAssembly build behaves the same and is only slightly slower.

## What the build produces

Plain HTML with almost no JavaScript, a sitemap (`/sitemap-index.xml`), an RSS feed (`/rss.xml`), canonical links, Open Graph tags and `BlogPosting` structured data that points to the author on https://shrikrishnan.me.

## Deployment

In the repository settings, Pages must use **GitHub Actions** as its source. The custom domain comes from `public/CNAME`.
