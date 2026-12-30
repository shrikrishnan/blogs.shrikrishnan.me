---
title: "My sync missed solutions: a paged list and two answer types"
description: "My extension skipped 187 of 682 solved problems, and could miss older answers. Counting the input by type and following every page closed both gaps."
pubDate: 2027-01-31T08:00:00+05:30
tags: ["api", "debugging", "chrome-extensions"]
---

> **How I checked this:** The counts come from Scaler Academy's problem list for my own account, read on 30 December 2026 through the same API that ScalerHub, my Chrome extension, uses. Nothing was written to Scaler. The diagram shows those counts.

**Short answer:** Count what the source has, grouped by type, and compare it with what you handle. Then check whether each list you read is paged. In my case, 187 of 682 solved problems were of two answer types that the sync ignored, and the list of submissions came in pages of which only the first was read.

ScalerHub saves accepted Scaler Academy solutions to a GitHub repository. It worked for every problem I tried. The
question I had not asked was: "every problem of which kind?"

## Words to know first

- **Paged list:** an API that returns a long list in parts. You ask for page 1, page 2 and so on.
- **Answer type:** how a problem is answered and judged. Scaler calls it the `judge`: code, SQL, multiple choice, or
  a project in a Git repository.
- **Backfill:** a one-time run that syncs everything that happened before the tool existed.

## Gap 1: two answer types

Scaler's problem list says, for each problem, how it is judged. I grouped my solved problems by that field:

```text
code               393
objective          183   (multiple choice)
code_no_template    87
sql                 15
maxwell              4   (projects)
```

The sync only knew `code`, `code_no_template` and `sql`. Multiple choice and project problems never matched, so they
were skipped without a word. That is 187 of 682, more than a quarter.

![682 solved problems: 495 code answers were handled before. 187, multiple choice and projects, were skipped.](/images/sync-missed-paged-list-answer-types/solved-by-type.svg)

*Picture 1: the bar I should have drawn on day one.*

Neither type has code to save, so each needed its own idea of "a solution":

- **Multiple choice:** the options come with the problem, and the submission holds the chosen ones as a JSON array
  such as `["601"]`. The README now lists every option as a checkbox, ticked where chosen.
- **Projects:** the submission holds the repository URL and the commit that was accepted. The README links both.

## Gap 2: a paged list of submissions

To find the accepted answer, the extension reads the submissions of a problem. That list is paged, and `meta.total`
holds the number of pages. Reading only the first page can miss older accepted submissions of a problem with many
attempts. The loop now follows every page (error handling left out here):

```js
async function submissions(t, p) {
  const all = [];
  for (let page = 1; page <= 20; page++) {
    const r = await getJson(`/api/v2/tests/${t}/problems/${p}/user_submissions?page=${page}&per_page=100`);
    all.push(...r.data.map(d => d.attributes));
    if (!r.data.length || page >= (r.meta?.total ?? 1)) break;
  }
  return all;
}
```

The loop stops on an empty page, on the last page that the API reports, or at 20 pages. The fixed limit protects
against an API that never says "last page".

## Be careful with what new types bring

Project problems come with more data than the sync needs. Among other things, the problem details include the login
for the Git server where students push their project. The extension never reads that field. It takes the repository
URL from the submission and cleans it first:

```js
// Only https, never credentials in the URL.
function safeUrl(u) {
  try {
    const url = new URL(String(u || '').trim());
    if (url.protocol !== 'https:') return '';
    url.username = '';
    url.password = '';
    return url.toString();
  } catch {
    return '';
  }
}
```

A URL such as `https://user:password@host/repo` would otherwise end up in a README on GitHub.

## Details that matter

- **Count by type before you trust "it works".** One query that groups the input by its type field would have shown
  the gap on the first day.
- **Make skips loud.** A problem of an unknown type should be counted as "skipped" in the summary, not dropped.
- **Look for page fields in every response.** `page`, `per_page`, `total`, `next` or a `Link` header all mean that
  there is more.
- **New types need new rules for sensitive data.** Decide which fields you read, not which ones you leave out.

## Takeaway

My sync was correct for what it knew. The missing part was knowing what was there. Group the source by type, follow
every page, and say out loud what you skip.
