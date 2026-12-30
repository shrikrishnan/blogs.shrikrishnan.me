---
title: "Building a Chrome extension with agent skills"
description: "How I built GreenTick, a Chrome extension, with four agent skills: the setup seen as a system, how to install the same skills, and every source I used."
pubDate: 2027-01-26T08:00:00+05:30
tags: ["chrome-extensions", "ai-agents", "github-copilot"]
---

> **How I checked this:** Everything below happened while building GreenTick in GitHub Copilot in VS Code, on Windows with Node.js 22, in December 2026. The install commands are the ones I ran, and the skill details come from the installed files and `skills-lock.json`. All links in the references were opened on 30 December 2026. The diagrams are simplified pictures of how the work went.

**Short answer:** Install the skills into the extension's repository with `npx`, then ask the agent for one change at a time. Each skill is a folder of written rules that the agent reads before it writes code. Four of them did most of the design and review work on my extension.

GreenTick is a small Chrome extension. When Scaler Academy accepts one of my solutions, it commits the code, the problem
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
- **Frontmatter:** the block between two `---` lines at the top of a Markdown file. In a skill it holds the `name`
  and `description`.
- **Lock file:** a file that records the exact version of everything installed, like `package-lock.json` for npm.
- **npx:** runs a Node.js package without installing it first.

![The content script on the Scaler page hands accepted solutions to the service worker, which commits them to GitHub. The popup and the settings page talk to the service worker.](/images/chrome-extension-with-agent-skills/extension-parts.svg)

*Picture 1: the parts of the extension.*

## The four skills

| Skill                                         | From               | What it decided in GreenTick                                             |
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

![A skill comes from the publisher's GitHub repository. Read its audit, install it with npx, and skills-lock.json records the exact commit.](/images/chrome-extension-with-agent-skills/skill-supply-chain.svg)

*Picture 2: how a skill gets into the repository.*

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

*Picture 3: a skill sits between the request and the code.*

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
  in again in GreenTick settings."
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

## The bigger picture: skills as a system

Step back from the extension and the setup looks like any other system design. There are four parts, and each one has
a single job.

![A request goes to the agent. The agent picks skills by description and loads them in three steps. It changes the repository with tools, and tests and screenshots send the result back to the agent.](/images/chrome-extension-with-agent-skills/skills-architecture.svg)

*Picture 4: the parts of the setup and how they talk to each other.*

- **The request is the input.** A small, specific request matches a skill. A vague one matches nothing in particular.
- **The agent routes and works.** It keeps only the name and description of every installed skill in view. When a
  request matches a description, it opens that skill's `SKILL.md`. That is the whole routing rule, which makes the
  description the most important line in a skill.
- **Skills are the knowledge layer.** The [Agent Skills specification](https://agentskills.io/specification) calls
  the loading *progressive disclosure*: name and description always, the `SKILL.md` body when the skill is picked, and
  files in `references/` or `scripts/` only when its steps point to them. In my repository `chrome-extensions` has 24
  files, but for the icons the agent needed only one guide from it, `references/extensions/icons.md`.
- **Tools and checks close the loop.** The agent edits files, runs commands and opens a headless browser. Tests and
  screenshots send the result back to it, so the next step starts from what actually happened.

If you think in backend terms, every piece has a familiar twin:

| Agent skills                     | Familiar equivalent                     |
| -------------------------------- | --------------------------------------- |
| `name` + `description`           | a route, or a plug-in manifest          |
| `SKILL.md` body                  | the handler, loaded only when routed to |
| `references/`, `scripts/`        | lazy-loaded modules                     |
| `skills-lock.json`               | `package-lock.json`                     |
| skills.sh audit                  | a dependency scan such as `npm audit`   |
| `node --test` + screenshots      | CI checks                               |

The four skills also show the three ways a skill can hold its knowledge. When you choose or write one, pick on
purpose:

| Where the rules live            | Example in GreenTick                                                                                         | Trade-off                                                        |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------- |
| Files inside the skill folder   | `chrome-extensions`, the taste skills                                                                         | Works offline, fixed by the lock file, stale until you update   |
| A pinned copy of upstream rules | `web-design-guidelines` bundles Vercel's rules file and names the exact upstream commit and its SHA-256 hash | The same rules on every review; you decide when to move forward |
| A search over a live catalogue  | `modern-web-guidance` runs `npx modern-web-guidance search` and `retrieve`                                    | Current and small in context; needs network and runs npm code   |

## Setting it up for your own project

This is the order I would follow next time, for any front-end project, not only a Chrome extension.

1. **List the jobs, not the tools.** For GreenTick the jobs were platform rules (Manifest V3), web platform features
   (CSS, accessibility, forms), a review, and layout and wording. One skill per job. Two skills for the same job give
   the agent advice that conflicts.
2. **Find one skill per job, close to the source.** [skills.sh](https://skills.sh/) lists skills by publisher
   repository with audit results. Prefer the platform's own team where it has one, like the Chrome team for Chrome.
3. **Read the audit and the `SKILL.md` before installing.** Look for commands it runs, network calls and hooks. For
   example, `design-taste-frontend` declares a hook that runs a Node.js script when a Claude Code session stops.
   Nothing wrong with that, but you should know it is there.
4. **Install into the repository and commit `skills-lock.json`.** The lock file records the source repository and
   commit of each skill, so the whole team works with the same rules.
5. **Check that the agent sees them.** In VS Code, type `/` in chat or run **Chat: Open Customizations** and open
   **Skills**. Then send a small request that should match one of them and watch which files the agent reads.
6. **Work in small requests and check every change.** Tests for logic, screenshots for anything you can see.
7. **Update on purpose.** Re-run the install command when you want newer rules. The new commit shows up as a change
   in `skills-lock.json`, so an update is reviewed like any other dependency bump.
8. **Write a skill for the rules only your project knows.** While building GreenTick I learned things no public skill
   covers. This is the skill I would add next. Because `.agents/` is ignored in my repository, it would go in
   `.github/skills/scaler-api/SKILL.md`, which VS Code also reads, so it is committed with the code:

```markdown
---
name: scaler-api
description: Rules for reading Scaler Academy data in GreenTick. Use when changing content.js, submissions, problem data or Maxwell projects.
---

# Scaler API rules

1. The submissions list is paginated. Follow every page.
2. Never read or store `git_credentials` from Maxwell problem details.
3. Only send GET requests to Scaler. The extension never changes data there.
```

## What I would tell myself before starting

- **Ask for one change at a time.** "Add dark mode" gets the dark mode guide read. "Make it nice" gets nothing in
  particular.
- **Use a review skill last.** `web-design-guidelines` is most useful on pages that already work.
- **Read the audit before you bypass it.** A skill can tell your agent to run commands.
- **Commit `skills-lock.json`, not the skills.** Anyone who clones the repository can see what was used and install
  the same versions.

If you want to try the same skills on your own extension, the three install commands above are all you need. Start with
`chrome-extensions`, it prevents the mistakes that break an extension before it even loads.

## References

**The skills I installed**

- [GoogleChrome/modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance): source of
  `chrome-extensions` and `modern-web-guidance`. Their pages on skills.sh:
  [chrome-extensions](https://skills.sh/GoogleChrome/modern-web-guidance/chrome-extensions) and
  [modern-web-guidance](https://skills.sh/GoogleChrome/modern-web-guidance/modern-web-guidance).
- The audit findings I read before installing:
  [chrome-extensions](https://www.skills.sh/googlechrome/modern-web-guidance/chrome-extensions/security/snyk) and
  [modern-web-guidance](https://www.skills.sh/googlechrome/modern-web-guidance/modern-web-guidance/security/snyk).
- [vercel-labs/agent-skills](https://github.com/vercel-labs/agent-skills): source of `web-design-guidelines`. The
  rules it bundles come from [vercel-labs/web-interface-guidelines](https://github.com/vercel-labs/web-interface-guidelines).
- [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill): source of `design-taste-frontend` and
  `taste-copywriting`.

**How skills work**

- [Use Agent Skills in VS Code](https://code.visualstudio.com/docs/agent-customization/agent-skills): where skills
  come from, how to check that the agent sees them, and how Copilot loads them.
- [Agent Skills specification](https://agentskills.io/specification): the `SKILL.md` format, folder layout and
  progressive disclosure.

**Reading I started from**

- [How to Hire Chrome Extension Developers](https://hivex.tech/blog/how-to-hire-chrome-extension-developers/) (Hivex)
- [Must Have Skills of Chrome Extension Developers](https://dev.to/alex_berdyshev/must-have-skills-of-chrome-extension-developers-2a81)
  (DEV Community)

Both are written for hiring, not building. I used them as a list of what an extension developer is expected to know,
such as Manifest V3, permissions, security and user experience, and then checked that the installed skills covered
each topic.
