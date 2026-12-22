# Quick add — design

Date: 2026-12-19 · Status: approved in conversation ("looks good")

## Why

The layout is fine; adding items is tedious. Today 添加 opens a sheet with about 10 fields, only 名称 is
required, 类别 must be re-picked from a dropdown, Return does nothing, and the sheet closes after every item.
Eight items is eight rounds of open → type → pick category → tap 添加.

## Goals

- Add several items in a row without the sheet closing: type, Return, type, Return.
- Fill the category (and other fields) automatically when the name is something the person already has.
- Suggest matching items from their modules while typing; one tap adds.
- Paste a list and get one item per entry.
- Keep the full form reachable (更多设置) for the rare item that needs it.
- Same quick add on the module page.

## Non-goals

- No change to editing an existing item (long press / 编辑 mode stays as is).
- No per-category inline "+" rows in the list.
- No server changes, no batch endpoint, no MCP/agent changes.

## Anti-goals (would make it a failure even if it "works")

- Return adding a half-typed name while a Chinese IME is still composing.
- Silent duplicates of something already on the list.
- Losing what was typed when an add fails.

## Approaches

1. **Quick-add box inside the existing sheet, client only** — chosen. The sheet's add mode becomes one text box
   plus a category chip; suggestions come from `listModules()` and the trip's own items; multiple names are
   added with sequential `addItem` / `addModuleItem` calls. Smallest change, no server work, reuses the
   existing full form behind 更多设置.
2. Inline "+ 添加" row at the end of every category group — dropped: changes the list layout the person likes,
   and doesn't help adding across categories.
3. Server batch endpoint with a textarea bulk import — dropped: more surface (schema, route, tests, MCP parity)
   for what sequential calls already handle for a handful of items.

## Behaviour (as approved, with my calls marked ★)

**Where:** the 添加 button on the trip page, the return page (phase defaults to 回程 there) and the module page.

**Box.** One text field, labelled 名称, focused on open. Return adds what's in it and clears it; focus stays.
Return is ignored while an IME is composing. The sheet stays open until closed.

**Splitting ★.** The text is split on newlines and `、 ， , ； ;`; leading bullets / numbering (`- • * 1. 1、`)
and the `[ ]` / `☐` checkbox marks from pasted lists are stripped; blanks and repeats within one batch are
dropped. A paste containing newlines is turned into `、`-separated text in the box, so the person sees it
before pressing Return. Each name is capped at 60 characters (server limit); longer ones are skipped with a
message.

**Known items.** The catalog is every module item (fetched once when the sheet opens; on the module page, the
other modules' items). This trip's own items aren't in it: any name already on the trip is "already there".
An exact match (`normalizeName`) copies that item's category, kind, qty, noReturn and note; on the trip page
per / visibility come from the item or, when it inherits, its module's defaults ★. On the module page a match
keeps per / visibility as the source item has them (null stays null, i.e. follows this module's defaults) ★.
Phase is always the page's default ★ (出发 on the trip page, 回程 on the return page, the source's on the module
page).

**Already there ★.** A name already on this trip (or in this module), any category, isn't added again; the
"刚加的" list shows `「牙刷」已经有了` for it.

**Unknown names** use the category chip: a `<select>` labelled 类别 next to the box. Its default is the last
category used this session (existing `trippack:last-category`), else 其他 on trips; on modules the module's first
custom category, else 其他 (as today). Changing it updates the remembered category.

**Suggestions.** While the box holds a single name, up to 5 catalog entries whose normalized name contains the
normalized text, excluding names already on this trip/module, one per name; each row shows name, category and
source module, with a 44px tap target. Tapping adds it (with its fields) and clears the box.

**刚加的.** Items added since the sheet opened, newest first, each with 撤销 (deletes it again: `deleteItem` /
`deleteModuleItem`). The trip list behind the sheet updates as items are added.

**Failure ★.** Adds run one after another. If one fails, the names not yet added (including the failed one) go
back into the box and the error message shows under it.

**更多设置.** Switches the sheet to today's full form, prefilled with the box's text (when it's a single name)
and the chip's category. From there it behaves exactly as today: adds one item and closes.

## Left to the builder

Component boundaries, the exact suggestion styling within the existing tokens, and test layout — follow the
project's patterns (Testing Library tests through `renderApp`, Chinese test names, 44px targets, both themes;
the screenshot script's `trip-ski-add` shot should show the new sheet).
