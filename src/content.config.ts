import { defineCollection } from "astro:content";
import { glob } from "astro/loaders";
import { z } from "astro/zod";

const posts = defineCollection({
  loader: glob({ base: "./src/content/posts", pattern: "**/*.{md,mdx}" }),
  schema: z
    .object({
      title: z.string().max(70),
      description: z.string().min(50).max(170),
      pubDate: z.coerce.date(),
      updatedDate: z.coerce.date().optional(),
      tags: z.array(z.string().regex(/^[a-z0-9-]+$/)).default([]),
      // Drafts are visible in `npm run dev` and left out of the production build.
      draft: z.boolean().default(false),
    })
    .refine((post) => post.draft || !post.description.startsWith("TODO"), {
      error: "Replace the TODO description before publishing.",
      path: ["description"],
    }),
});

export const collections = { posts };
