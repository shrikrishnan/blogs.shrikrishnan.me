import { getCollection, type CollectionEntry } from "astro:content";

export type Post = CollectionEntry<"posts">;

/** The moment that decides what is published. PREVIEW_AS_OF (a date-time) lets a build act as if it ran later. */
function publishClock(): Date {
  const asOf = import.meta.env.PREVIEW_AS_OF;
  if (!asOf) return new Date();
  const date = new Date(asOf);
  if (Number.isNaN(date.valueOf()))
    throw new Error(`PREVIEW_AS_OF is not a valid date: ${asOf}`);
  return date;
}

/**
 * Published posts, newest first. In production, drafts and posts dated in the future are left out;
 * the daily build in .github/workflows/deploy.yml releases a scheduled post once its date has passed.
 * While developing, everything is included.
 */
export async function getPosts(): Promise<Post[]> {
  const now = import.meta.env.PROD ? publishClock() : null;
  const posts = await getCollection("posts", ({ data }) =>
    now ? !data.draft && data.pubDate.valueOf() <= now.valueOf() : true,
  );
  return posts.sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
  );
}

export function readingMinutes(post: Post): number {
  const words = (post.body ?? "").split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 220));
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function tagCounts(posts: Post[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags)
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  }
  return [...counts.entries()].sort(
    (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
  );
}
