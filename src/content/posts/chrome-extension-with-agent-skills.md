---
title: "Building a Chrome extension with agent skills"
description: "How I built ScalerHub, a Chrome extension that saves Scaler solutions to GitHub, with four agent skills, and how to install the same skills yourself."
pubDate: 2027-01-26T08:00:00+05:30
tags: ["chrome-extensions", "ai-agents", "github-copilot"]
---

> **How I checked this:** Everything below happened while building ScalerHub in GitHub Copilot in VS Code, on Windows with Node.js 22, in December 2026. The install commands are the ones I ran. The diagrams are simplified pictures of how the work went.

**Short answer:** Install the skills into the extension's repository with `npx`, then ask the agent for one change at a time. Each skill is a folder of written rules that the agent reads before it writes code. Four of them did most of the design and review work on my extension.

ScalerHub is a small Chrome extension. When Scaler Academy accepts one of my solutions, it commits the code, the problem
statement, the topic and the difficulty to a GitHub repository. It also syncs multiple-choice answers and links to
project repositories.

The sync logic was the easy part. The hard part was everything around it: the popup, the settings page, sign-in, light
and dark mode, error messages, the icon. That is where agent skills helped, and this post is about them.

## Words to know first

- **Chrome extension:** a small program that adds features to the browser. Edge runs the same extensions.
- **Manifest V3:** the current format of an extension, described in `manifest.json`.
- **Content script:** code that the extension runs inside a web page, here the Scaler page.
- **Service worker:** the extension's background code. It starts when needed and stops when idle.
- **Popup:** the small window that opens when you click the extension's icon.
- **Agent skill:** a folder with a `SKILL.md` file of instructions, and sometimes guides and scripts. A coding agent
  reads it when a task matches its description.
- **npx:** runs a Node.js package without installing it first.

![The content script on the Scaler page hands accepted solutions to the service worker, which commits them to GitHub. The popup and the settings page talk to the service worker.](/images/chrome-extension-with-agent-skills/extension-parts.svg)

*Picture 1: the parts of the extension.*

## The four skills

| Skill                                         | From               | What it decided in ScalerHub                                             |
| --------------------------------------------- | ------------------ | ------------------------------------------------------------------------ |
| `chrome-extensions`                           | Google Chrome team | Manifest V3 rules, real icon files, state in storage, not in the worker  |
| `modern-web-guidance`                         | Google Chrome team | Dark mode, accessible status messages, forms, the theme switch           |
| `web-design-guidelines`                       | Vercel             | A review checklist: loading buttons, `…`, confirmations, error wording   |
| `design-taste-frontend` + `taste-copywriting` | taste-skill        | Layout and words: one main button, start inside the task, plain language |

## Installing them

All four go into the extension's own repository, under `.agents/skills/`. Run these in the repository folder:

```bash
# chrome-extensions + modern-web-guidance (Google Chrome)
npx -y modern-web-guidance@latest install --choose --telemetry=false

# web-design-guidelines (Vercel)
npx -y skills add https://github.com/vercel-labs/agent-skills --skill web-design-guidelines

# design-taste-frontend + taste-copywriting
npx -y skills add https://github.com/Leonxlnx/taste-skill --skill design-taste-frontend --skill taste-copywriting
```

The first install stopped with a security message: the skills.sh audit had flagged both Chrome skills. I read the
findings before going on. One was about an example `curl` command with a placeholder key. The other was that the
skill tells the agent to run the latest version of its own npm package and not to inspect one of its scripts. Neither
showed bad intent, so I installed them with `--bypass-audit`. Read the findings for yourself before you do the same:
a skill runs with the same permissions as your agent.

The installer also writes `skills-lock.json`, a list of what was installed. I commit that file and keep the skill
folders themselves out of Git:

```gitignore
# AI agent skills installed locally (listed in skills-lock.json)
.agents/
.claude/
```

## How a change went

I never asked for "a good design". I asked for one change, for example "add a light and dark mode". The agent
matched the request to a skill, read its guide and only then wrote code.

![I ask for a change. The agent reads the matching skill's guide, edits the popup and settings, and the result is checked with tests and screenshots.](/images/chrome-extension-with-agent-skills/skill-in-the-loop.svg)

*Picture 2: a skill sits between the request and the code.*

`modern-web-guidance` is not copied into your project. It is a search over current guides:

```bash
npx -y modern-web-guidance@latest search "dark mode color scheme"
npx -y modern-web-guidance@latest retrieve "dark-mode-toggle"
```

The dark mode guide changed my plan. I would have toggled a CSS class. The guide says to keep
`<meta name="color-scheme">` as the single switch, store only Light or Dark (System means "nothing stored"), and apply
the stored value before the first paint so the page does not flash. Extension pages block inline scripts, so that
first-paint code became a tiny external file:

```js
// src/theme-boot.js (the core of it), loaded in <head> before the stylesheet
const meta = document.querySelector('meta[name="color-scheme"]');
const stored = localStorage.getItem('color-scheme');
if (stored === 'light' || stored === 'dark') meta.content = stored;
```

## What each skill actually changed

- **chrome-extensions:** My manifest had no icons, so the toolbar showed a grey letter. The skill's rule is "only
  reference files you create", so the agent wrote a small Python script that draws the 16, 32, 48 and 128 pixel icons
  from one shape.
- **modern-web-guidance:** Messages such as "Saved" now sit in `role="status"` so screen readers announce them. Every
  label is tied to its field. Buttons are disabled while their request runs, so one click cannot commit twice.
- **web-design-guidelines:** I ran it as a review of the finished pages. It found `...` instead of `…`, numbers that
  jumped as they changed (fixed with `tabular-nums`), a Sign out button with no confirmation, and errors that said
  what went wrong but not what to do. "GitHub 401" became "Your GitHub sign-in expired or the token is invalid. Sign
  in again in ScalerHub settings."
- **taste skills:** The old popup had three stat boxes and two equally loud green buttons. Now it shows the actions
  that fit the current tab, one green button per view, and plain counts such as "128 synced, 0 waiting". The settings page
  shows what is true ("Private, branch main") with a Change button, instead of always showing an empty form.

The icon started as an image from Gemini (Nano Banana): a check mark whose long stroke becomes an upload arrow. The
image carried a visible Gemini mark, so I did not ship it. The agent copied its proportions into the same Python
script, which now writes an SVG and the PNG sizes.

## Checking the result

An extension page cannot simply be opened as a web page: its code calls `chrome.storage` and `chrome.runtime`. For
screenshots, the agent served the repository on `127.0.0.1` and loaded each page into a small preview page that
defines a fake `chrome` object first. Headless Edge then took a screenshot in light and in dark mode:

```powershell
# simplified: one page, one theme
msedge --headless=new --force-dark-mode --window-size=352,420 `
  --screenshot=popup-dark.png http://127.0.0.1:8791/preview/popup.html
```

Looking at those pictures caught two things that the tests could not: a label that broke in the middle of a word, and
a "12 minutes ago" that was too wide for its box. The logic itself is covered by `node --test`.

## What I would tell myself before starting

- **Ask for one change at a time.** "Add dark mode" gets the dark mode guide read. "Make it nice" gets nothing in
  particular.
- **Use a review skill last.** `web-design-guidelines` is most useful on pages that already work.
- **Read the audit before you bypass it.** A skill can tell your agent to run commands.
- **Commit `skills-lock.json`, not the skills.** Anyone who clones the repository can see what was used and install
  the same versions.

If you want to try the same skills on your own extension, the three install commands above are all you need. Start with
`chrome-extensions`, it prevents the mistakes that break an extension before it even loads.
