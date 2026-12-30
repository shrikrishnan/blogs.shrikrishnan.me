---
title: "The hidden attribute did nothing: display: flex won"
description: "My code set hidden on a button row and the row stayed on screen. A display: flex rule beats the browser's own hidden rule. Measured in Edge, fixed in one line."
pubDate: 2027-01-29T08:00:00+05:30
tags: ["css", "browsers", "debugging"]
---

> **How I checked this:** Measured with a small test page in headless Edge on Windows, 30 December 2026. The bug itself happened in the popup of ScalerHub, my Chrome extension. The diagram is a simplified picture of the CSS cascade.

**Short answer:** `hidden` only works through a `display: none` rule in the browser's own stylesheet. Any `display` rule in your stylesheet, such as `display: flex`, wins over it. Add `[hidden] { display: none !important; }` once, at the top of your CSS.

The popup of my extension shows different buttons depending on the tab: sync buttons on a Scaler page, an "Open
Scaler Academy" button anywhere else. The script set `hidden` on the row that should not show. Both rows stayed on
screen.

## Words to know first

- **`hidden` attribute:** an HTML attribute that hides an element, as in `<div hidden>`. In JavaScript:
  `element.hidden = true`.
- **Browser stylesheet:** the CSS that the browser applies to every page before yours. It is where `hidden` gets its
  effect.
- **Cascade:** the rules that decide which CSS declaration wins when several apply to the same element.
- **`!important`:** marks a declaration so that it wins over normal ones.

## What happened

The row had a layout rule:

```css
.actions { display: flex; flex-direction: column; gap: 8px; }
```

```html
<div class="actions" hidden>…</div>
```

The browser's stylesheet says, roughly, `[hidden] { display: none }`. In the cascade, your stylesheet comes after
the browser's, and that order matters more than how specific the selector is. So `.actions { display: flex }` wins,
and the element is displayed although the attribute is there.

![The hidden attribute relies on display: none from the browser's own CSS. Your display: flex wins, so the element stays visible. One !important rule fixes it.](/images/hidden-attribute-display-flex/why-it-lost.svg)

*Picture 1: the attribute is there, but the browser's rule loses.*

## The measurement

A test page with two hidden elements, both with `display: flex`. The second one sits inside an area that has the fix.
The page wrote the computed `display` of each into itself, and headless Edge printed the page:

```text
without rule: flex | with [hidden] rule: none
```

The first element, `hidden` attribute and all, was laid out as `flex`.

## The fix

One rule at the top of the stylesheet:

```css
[hidden] { display: none !important; }
```

Now `hidden` means hidden again, whatever the element's own `display` is. Every `element.hidden = true` in the
popup and settings page started working without touching the JavaScript.

## Details that matter

- **You cannot show a hidden element with CSS any more.** That is the point of the rule. To show it, remove the
  attribute.
- **It is not only `flex`.** `grid`, `block` and `inline-flex` all win over the browser's rule in the same way.
- **Check your CSS reset.** Some resets include a `[hidden]` rule. Without `!important`, a `display` rule with a more
  specific selector, or one that comes later, still wins.

## Takeaway

When `hidden` seems to do nothing, look for a `display` rule on the same element. Then add
`[hidden] { display: none !important; }` once and stop thinking about it.
