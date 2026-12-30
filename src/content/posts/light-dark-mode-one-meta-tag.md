---
title: "Light and dark mode with one meta tag and light-dark()"
description: "A System, Light and Dark switch with no theme classes: one meta tag decides, light-dark() picks the colours, and a tiny script stops the flash on load."
pubDate: 2027-01-28T08:00:00+05:30
tags: ["css", "browsers", "chrome-extensions"]
---

> **How I checked this:** Built for the popup and settings page of GreenTick, my Chrome extension, and checked with headless Edge screenshots in light and dark mode. The meta tag test below ran in Edge on Windows on 30 December 2026. The diagram is a simplified picture of how the pieces connect.

**Short answer:** Write every colour as `light-dark(light, dark)`, let the `<meta name="color-scheme">` tag be the only switch, and copy its value into the CSS `color-scheme` property with two `:has()` rules. Store the choice only when it is Light or Dark, and apply it from a small script in `<head>` before the first paint.

I wanted the usual three options: follow the system, always light, always dark. The approach I knew was a `dark`
class on `<html>` plus a second set of colours. The [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)
skill suggested something smaller, and it worked with less code.

## Words to know first

- **`color-scheme`:** tells the browser whether a page supports light, dark or both. It also changes the browser's own
  parts, such as scroll bars and form fields.
- **`light-dark()`:** a CSS function with two colours. The browser uses the first in light mode and the second in
  dark mode.
- **`:has()`:** a CSS selector that matches an element when something inside it matches.
- **First paint:** the moment the page first appears on screen.

![The choice sets the meta tag. A :has() rule copies it into color-scheme, and light-dark() picks each colour.](/images/light-dark-mode-one-meta-tag/one-switch.svg)

*Picture 1: one switch, everything else follows.*

## The colours

```css
:root {
  color-scheme: light dark;
  --ink: light-dark(#1f2328, #e8eaed);
  --bg: light-dark(#ffffff, #151618);
  --error: light-dark(#cf222e, #ff7b72);

  &:has(> head > meta[name="color-scheme"][content="light"]) { color-scheme: light; }
  &:has(> head > meta[name="color-scheme"][content="dark"]) { color-scheme: dark; }
}
```

`color-scheme: light dark` means "follow the system". Each colour is written once, with both values next to each
other, so a missing dark colour is easy to spot.

The two `:has()` lines exist because the CSS property wins over the meta tag. Once `:root` says `light dark`, changing
the meta tag alone would do nothing. These rules make the CSS follow the tag. I tested it in Edge with the system set
to light and the tag set to `dark`, reading the background colour of a test page:

```text
without the :has() rule -> rgb(255, 255, 255)   (still light)
with the :has() rule    -> rgb(0, 0, 0)         (dark, as chosen)
```

## The switch

The page starts with the tag set to "both":

```html
<meta name="color-scheme" content="light dark">
```

The settings page has three radio buttons with the values `light dark`, `light` and `dark`. Choosing one sets the
tag and remembers the choice. System means "nothing stored", so a later change of the system theme is followed again:

```js
meta.content = input.value;
if (input.value === 'light dark') localStorage.removeItem('color-scheme');
else localStorage.setItem('color-scheme', input.value);
```

## No flash on load

A stored Dark choice has to be applied before the page appears, or it flashes light first. Normally that is a short
inline script in `<head>`. Extension pages block inline scripts (the default Manifest V3 content security policy
allows only `'self'`), so it is a separate file, loaded before the stylesheet:

```js
// theme-boot.js
(() => {
  const meta = document.querySelector('meta[name="color-scheme"]');
  try {
    const stored = localStorage.getItem('color-scheme');
    if (stored === 'light' || stored === 'dark') meta.content = stored;
  } catch {}
  addEventListener('storage', e => {
    if (e.key === 'color-scheme') meta.content = e.newValue || 'light dark';
  });
})();
```

```html
<meta name="color-scheme" content="light dark">
<script src="../src/theme-boot.js"></script>
<link rel="stylesheet" href="../ui.css">
```

The `storage` listener is a free extra. The event fires in the other open pages of the same origin, so a popup that
is open while you change the theme in settings switches at once.

## Details that matter

- **Show what System means right now.** The settings page says "System (currently dark)", using
  `matchMedia('(prefers-color-scheme: dark)')`, and updates it when the system changes.
- **Browser support.** `light-dark()` works in Chrome and Edge 123, Firefox 120 and Safari 17.5 or later. For an
  extension that runs only in current Chrome and Edge, that is no limit.
- **Test both themes on purpose.** Headless Edge takes a dark screenshot with `--force-dark-mode`. Looking at both
  pictures side by side is the quickest way to find a colour that has no dark value.

## Takeaway

You do not need a theme class or a second stylesheet. One meta tag is the switch, `light-dark()` holds both colours,
and a three-line script makes a stored choice apply before anything is drawn.
