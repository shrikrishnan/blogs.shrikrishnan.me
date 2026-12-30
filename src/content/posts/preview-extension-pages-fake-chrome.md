---
title: "Screenshot Chrome extension pages without loading the extension"
description: "Extension pages call chrome.* APIs, so they break when opened as plain files. A small preview page with a fake chrome object lets headless Edge screenshot them."
pubDate: 2027-02-01T08:00:00+05:30
tags: ["chrome-extensions", "testing", "browsers"]
---

> **How I checked this:** The preview page below is the one I ran against the popup of GreenTick, my Chrome extension, on Windows with Python and Edge on 30 December 2026. The two screenshots in this post came out of it. The diagram is a simplified picture of the steps.

**Short answer:** Serve the extension folder from a local web server. Write a preview page that defines a fake `window.chrome` with test data, then loads the real page's markup and script module. Point headless Edge at the preview page to get screenshots in light and dark mode.

While redesigning the popup and settings page of my extension, I wanted a picture after every change, in both
themes. Loading the unpacked extension and clicking its icon works for a person, but not for a script, and it is slow
when you do it twenty times.

## Words to know first

- **Popup:** the small window that opens when you click an extension's icon. It is a normal HTML page inside the
  extension.
- **`chrome.*` APIs:** functions that only exist inside an extension, such as `chrome.storage` and `chrome.runtime`.
- **Fake (or stub):** a stand-in object with the same shape as the real one, which returns test data.
- **Headless Edge:** Edge running without a window. It can load a page and save a screenshot.

## Why the page does not open on its own

Open `popup.html` straight from disk and nothing useful appears. The script calls `chrome.runtime.sendMessage(...)`
and `chrome.storage.onChanged`, and outside an extension there is no `chrome.runtime` or `chrome.storage`, so the
script stops with an error before it fills in a single number. The page needs something that answers those calls.

![Serve the folder on 127.0.0.1, define a fake chrome object with test data, load the real page's markup and script, then take light and dark screenshots.](/images/preview-extension-pages-fake-chrome/preview-steps.svg)

*Picture 1: four steps, and the extension never has to be installed.*

## The preview page

First list which `chrome.*` calls the page makes. For my popup that was a search through `popup.js`:
`runtime.sendMessage`, `tabs.query`, `tabs.sendMessage` and `storage.onChanged`. The fake only needs those:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="color-scheme" content="light dark">
  <link rel="stylesheet" href="/ui.css">
  <script>
    // Stand-in for the extension APIs that popup.js calls.
    const status = {
      configured: true, repo: 'octocat/scaler-solutions', branch: 'main',
      synced: 128, queued: 0, lastSync: new Date(Date.now() - 12 * 60000).toISOString(),
    };
    window.chrome = {
      runtime: { sendMessage: async msg => (msg.type === 'status' ? status : { ok: true }) },
      tabs: {
        query: async () => [{ id: 1, url: 'https://www.scaler.com/academy/mentee-dashboard/problems' }],
        sendMessage: async () => ({ ok: true }),
      },
      storage: { onChanged: { addListener() {} }, local: { get: async () => ({}) } },
    };
  </script>
</head>
<body>
  <script type="module">
    const html = await (await fetch('/popup/popup.html')).text();
    const page = new DOMParser().parseFromString(html, 'text/html');
    document.body.prepend(page.querySelector('main'));
    await import('/popup/popup.js');
  </script>
</body>
</html>
```

It lives in a `preview/` folder next to `popup/`, so the relative image paths in the popup's markup still point to the
right files. The fake tab URL is a Scaler page, so the popup shows its sync buttons. Change the test data to see the
other states, for example `configured: false` for the "Connect GitHub" view.

## Taking the pictures

```powershell
python -m http.server 8795 --bind 127.0.0.1 --directory C:\github.com\greentick-scaler

msedge --headless=new --blink-settings=preferredColorScheme=1 --window-size=500,420 `
  --screenshot=popup-light.png http://127.0.0.1:8795/preview/popup.html
msedge --headless=new --force-dark-mode --window-size=500,420 `
  --screenshot=popup-dark.png http://127.0.0.1:8795/preview/popup.html
```

`preferredColorScheme=1` asks for light, `--force-dark-mode` for dark. These are the two pictures that came out:

![The GreenTick popup in light mode: repository link, 128 synced, 0 waiting, last synced 12 minutes ago, and two sync buttons.](/images/preview-extension-pages-fake-chrome/popup-light.png)

*Picture 2: light mode, from the preview page.*

![The same popup in dark mode.](/images/preview-extension-pages-fake-chrome/popup-dark.png)

*Picture 3: dark mode, same test data.*

## Details that matter

- **Bind to 127.0.0.1.** `--bind 127.0.0.1` keeps the server off your network. It serves your whole folder.
- **Use a web server, not `file://`.** Module scripts and `fetch` of local files do not work from `file://` pages.
- **Wait for the script.** Add `--virtual-time-budget=3000` if the screenshot shows an empty page. It gives the
  page's async code time to finish before the picture is taken.
- **Headless Edge has a minimum window width.** A popup is about 350 pixels wide, but the screenshot comes out wider,
  so leave room on the right.
- **This is for looks, not logic.** The fake returns what you tell it. Keep testing the real logic with unit tests,
  and still click through the installed extension before a release.

## Takeaway

An extension page is ordinary HTML with a few extra globals. Give it a fake for those globals and any browser can show
it, including one with no window that saves a screenshot after every change.
