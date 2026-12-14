// Creates a draft post with valid front matter.
// Usage: npm run new-post -- "Post title" [tag1,tag2]
import { existsSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const [title, tagArg = ''] = process.argv.slice(2);

const fail = (message) => {
  console.error(message);
  process.exit(1);
};

if (!title) fail('Usage: npm run new-post -- "Post title" [tag1,tag2]');
if (title.length > 70) fail(`The title is ${title.length} characters. The limit is 70.`);

const slug = title
  .toLowerCase()
  .normalize('NFKD')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-|-$/g, '');
if (!slug) fail('The title needs at least one letter or digit.');

const tags = tagArg.split(',').map((tag) => tag.trim().toLowerCase()).filter(Boolean);
const badTag = tags.find((tag) => !/^[a-z0-9-]+$/.test(tag));
if (badTag) fail(`Tag "${badTag}" is not allowed. Use lower case letters, digits and dashes.`);

const file = join(root, 'src', 'content', 'posts', `${slug}.md`);
if (existsSync(file)) fail(`${file} already exists.`);

// en-CA formats as YYYY-MM-DD; the blog is written in India Standard Time.
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());

const content = `---
title: ${JSON.stringify(title)}
description: "TODO: write a 50 to 170 character summary of what this post teaches and why it is useful."
pubDate: ${today}
tags: [${tags.map((tag) => JSON.stringify(tag)).join(', ')}]
draft: true
---

## What I learned

## Why it matters

## Try it yourself
`;

writeFileSync(file, content, 'utf8');
console.log(`Created src/content/posts/${slug}.md as a draft.`);
console.log('Fill it in, replace the TODO description, then remove "draft: true" to publish.');
