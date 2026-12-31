---
title: "Is my blog on Google? site: said no, Search Console said yes"
description: "A site: search for my blog found nothing, yet Search Console showed four posts indexed. How I checked each post, why new ones were unknown, and the daily routine."
pubDate: 2027-02-05T08:00:00+05:30
tags: ["seo", "google-search", "blogging"]
---

> **How I checked this:** On 30 and 31 December 2026 I checked my blog, `blogs.shrikrishnan.me`, with a `site:` search on Google and Bing, then in Google Search Console (Overview, Sitemaps and URL Inspection for every live post). The sitemap and response headers come from `curl`. Statements about Google's tools are from Google's own Search Console screens and documentation.

**Short answer:** Do not judge indexing from a `site:` search. Mine returned "did not match any documents" while four of the blog's pages were in fact indexed. The tool that answers the question is **URL Inspection** in Search Console, one URL at a time. It also showed why the newest posts were missing: Google had never heard of them. **Request indexing** put each one in a priority crawl queue. For a blog that publishes daily, that click is the one routine step that matters.

## The check that misled me

The quick test everyone knows:

```text
site:blogs.shrikrishnan.me
```

Google answered "Your search - site:blogs.shrikrishnan.me - did not match any documents." Bing showed "242 results",
but every one of them was about an Indian entrance exam. With no match for the operator, Bing had simply dropped it
and searched for the words. Both answers looked like "not indexed". Neither was true.

`site:` is a search like any other, not a report on the index. For a small, new site its result is not reliable in
either direction, so I stopped using it as a test.

## Search Console: what the property already knew

Search Console has two kinds of property. A **URL-prefix** property covers one exact origin, such as
`https://blogs.shrikrishnan.me/`. A **Domain** property covers the domain and every subdomain and protocol. A Domain
property has to be verified through DNS, either with a TXT record or with a CNAME record of the form
`<random>.shrikrishnan.me → gv-<token>.dv.googlehosted.com.`. I had done that weeks earlier, so the record was already
in my zone and the property `shrikrishnan.me` covered the main site, the blog and the GreenTick site.

The Overview for the whole domain said:

| Report      | Value                                   |
| ----------- | --------------------------------------- |
| Performance | 2 web search clicks in three months     |
| Indexing    | 16 pages indexed, 2 not indexed         |
| HTTPS       | 6 URLs checked, all served over HTTPS   |

So Google knew about the domain. The question was which blog posts it had.

## Sitemaps: submitted, read, and not the reason for anything

The Sitemaps report showed the blog's sitemap index, submitted on 14 December and last read on 25 December, status
"Success". I submitted it again, and Google read it within seconds. I also submitted the file it points to,
`sitemap-0.xml`. That row first showed "Couldn't fetch", which is the normal state right after a submission. The
file itself was fine:

```powershell
curl.exe -s -A "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" `
  -o NUL -w "%{http_code} %{content_type} %{size_download}`n" https://blogs.shrikrishnan.me/sitemap-0.xml
# 200 application/xml 1928
```

It lists 22 URLs: the home page, seven posts and the tag pages. It has no `<lastmod>` dates, which Google uses to decide
what to crawl again. Adding them from each post's date is on my list.

URL Inspection later showed that the sitemap had not been how Google found anything (next section).

## URL Inspection, post by post

URL Inspection answers three questions for one URL: does Google know it, did it crawl it, and is it in the index.
Here is the result for every live page, inspected on 31 December:

| Page                                             | Published | Result                                                            |
| ------------------------------------------------ | --------- | ----------------------------------------------------------------- |
| Blog home                                        | 14 Dec    | URL is on Google                                                  |
| Welcome                                          | 14 Dec    | URL is on Google                                                  |
| Why this blog runs on Astro                      | 14 Dec    | URL is on Google                                                  |
| Reusable GitHub Actions workflows                | 14 Dec    | URL is on Google                                                  |
| Two Python servers on one Windows port           | 27 Dec    | URL is not on Google: **URL is unknown to Google**                |
| Flyway checksum mismatch                         | 28 Dec    | URL is not on Google: **URL is unknown to Google**                |
| Why my release workflow never ran                | 29 Dec    | URL is not on Google: **URL is unknown to Google**                |
| PowerShell 5.1 writes UTF-16                     | 30 Dec    | URL is not on Google: **URL is unknown to Google**                |

The details of the indexed posts explain the pattern. Their last crawls were on 21 and 22 December. Under
**Discovery**, every one said "Sitemaps: No referring sitemaps detected", and the referring pages were links: the
main site `shrikrishnan.me`, the blog's home page, the RSS feed and tag pages. Google found the first posts by
following links during a crawl. It had not come back since, so the four posts published after 22 December did not
exist for it yet.

![A post goes live, is discovered through links or the sitemap, is crawled and is indexed. Request indexing puts the URL straight into the crawl queue.](/images/google-search-console-is-my-blog-indexed/path-to-index.svg)

*Picture 1: the path to the index, and the shortcut.*

"Unknown to Google" is the most harmless result there is: nothing is wrong with the page, Google just has not seen
it. The fix is to tell it.

## Request indexing

On each unknown URL I clicked **Request indexing**. Search Console first fetches the live page to check that it can
be indexed, which takes up to a minute or two, and then says:

> Indexing requested. URL was added to a priority crawl queue. Submitting a page multiple times will not change its queue position or priority.

That last sentence is worth reading twice: click once per URL and move on. There is a daily limit on requests per
property, so spend them on new posts, not on pages that are already indexed.

## A trap when you script the inspection

I first drove URL Inspection with a browser script that typed each URL and read the result. The results came back
one URL behind: the screen still showed the previous result while the new inspection loaded, and my script read it.
In my first pass, the "Two Python servers" post seemed indexed, with the "Welcome" post's canonical URL. Two checks
catch this:

- wait until the URL shown at the top of the result equals the URL you typed, and
- compare **User-declared canonical** with the inspected URL. On an indexed page of a simple blog, they are equal.

A second, more serious lesson: driving Google account pages from an automated browser made Google flag the session.
I got a "Suspicious activity in your account" alert, and that browser was signed out. Nothing was compromised, and
the devices page showed only my own devices, but I now click Search Console by hand. If you want to automate this, use
the official Search Console API with your own credentials instead of a scripted browser.

## What the API can and cannot do

The Search Console API has a **URL Inspection** method that returns the same index status as the screen. That makes a
daily "are yesterday's posts indexed?" check easy to automate. It has **no** "request indexing" method. Google's
separate Indexing API is only for job postings and livestream pages. So the one action that speeds up a new post
stays a manual click.

Bing is different. My deploy workflow already sends new URLs to IndexNow after every deploy, and the log shows
`IndexNow answered 200.`. IndexNow is used by Bing, Yandex and others, not by Google.

## My routine from now on

For a blog with one post a day:

1. **The day a post goes live** (about 15:00 India time, after the daily build): open URL Inspection, paste the
   post's URL, click **Request indexing**. One minute.
2. **Weekly:** open **Indexing → Pages** and read the reasons next to "not indexed". "Discovered - currently not
   indexed" and "Crawled - currently not indexed" are Google's own choices, and there is no setting to change them.
   Anything else, such as a redirect, a 404 or a `noindex`, is my bug.
3. **Monthly:** open **Performance**, filter by page `blogs.shrikrishnan.me`, and look at which queries bring
   impressions. That shows which topics people actually search for.
4. **Never again:** use `site:` as proof of anything.
