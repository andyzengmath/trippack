# Hotel stays that look like the hotel's own app — design

Date: 2026-12-22 · Status: approved 2026-12-22. Product calls made while drafting are marked ★.

## Why

The owner wants stays in TripPack to look the way they do in the Hilton Honors app: a big, good-looking photo of
the hotel with the stay's key facts. Today a stay is a one-line text row. They suggested logging in to the hotel
websites on their own computer so an import can bring the photos in.

## What's there today

- A stay is an itinerary item with `type: 'lodging'`: `title`, check-in / check-out (`startAt` / `endAt` with
  IANA zones `startTz` / `endTz`), `address`, `vendor`, `confirmation`, `hasKitchen`, `note`, `externalRef`.
  No photo, phone or website.
- The trip page's 行程 card (`ItineraryCard`) shows every item as a text row: type icon, name,
  "2/13 15:00 · address", and an 导入 badge for imported items. Tapping a row opens the edit form
  (`/trips/:id/itinerary/:itemId`).
- Stays come from booking emails through the local agent (Mac 助手 panel, Claude Code or Codex → MCP
  `upsert_itinerary_item`, deduplicated by `externalRef`, else type + vendor + confirmation), or by hand.
- The site sends no Content-Security-Policy, so images hosted elsewhere can load.
- Backups (`ExportDoc` in `src/shared/schemas.ts`) use strict per-field schemas, so new columns need export
  and import changes.
- Many stays are booked through card travel portals (Chase, Amex, Citi) rather than with the hotel.

## What changes the picture

- The photos in the Hilton app are the hotel's own photos. The hotel also publishes them on its public
  property page and usually in the confirmation email. Getting them needs no login, and works the same for
  stays booked through Chase, Amex or Citi.
- Logging in only helps with bookings that show up in the hotel account. Portal bookings mostly don't until
  after checkout. The booking details
  themselves are already in the emails the agent reads.
- TripPack's server can't use a login made on the owner's computer. Anything login-based needs a local piece: the
  Mac app, a browser bookmark, or the local agent.

## Goals

- Every stay can carry a hotel photo, a phone number and a website.
- Stays look native on the phone and the Mac, in light and dark, in all three trip themes.
- During a trip, the trip page opens with a big card for tonight's hotel (or the next one).
- Tapping a stay opens a stay page: big photo, dates and nights, check-in and check-out times in the hotel's
  zone, confirmation number (tap to copy), address (tap for Maps), phone (tap to call), website, note, 编辑.
- Photos are filled when stays are imported, and can be set by hand.
- After release, the stays already on upcoming trips get their photos.

## Non-goals (this round)

- Reading reservations out of hotel accounts (see "Later" below).
- Uploading photos from the phone's library (needs file storage).
- Caching or proxying images on TripPack's server.
- Photos for flights, cars, trains and tickets.

## Anti-goals

- Broken-image icons or empty grey boxes: every photo slot has a designed fallback.
- A photo of the wrong hotel (another property of the same brand). No photo beats a wrong one.
- A slower or jumpy trip page: images load lazily, their box is sized before they load, nothing shifts.
- Keeping anything from hotel accounts (cookies, passwords, loyalty numbers).

## Approaches

1. **Photos from the hotel's public page, filled at import — chosen ★.** Three new fields (photo, phone,
   website). The trip-prep skill has the agent find each hotel's official property page and save its main
   photo, phone and website; the stay form takes a pasted photo link. No login, works for every booking
   channel, no Mac work.
2. **A 酒店网站 window in the Mac app** (the owner's suggestion). They log in to Hilton, Marriott and others inside
   TripPack.app, opens a reservation and clicks 导入; the app reads the page on the Mac and matches or adds
   the stay. The most native, and it also picks up room type for direct bookings; but Mac only, per-site
   page reading (Hilton first), more work, and portal bookings aren't there before checkout. Kept as a later
   add-on that needs its own go-ahead.
3. **A browser bookmark button** doing the same from Chrome or Safari (iPhone too). Dropped: Chrome applies
   each site's Content-Security-Policy to bookmarklets, so it fails on some hotel sites, and it's the least
   native.

## Design

### Data ★

- New columns on `itinerary_items`: `image_url TEXT` (nullable), `phone TEXT NOT NULL DEFAULT ''`,
  `website TEXT NOT NULL DEFAULT ''`. Use the next free migration number (0003 today; check first, because
  another session is working in this folder).
- Shared type and schemas: `imageUrl: string | null`, `phone: string`, `website: string`, accepted on every
  itinerary type by the API (simplest), shown in the UI for stays only.
  - `imageUrl`, `website`: absolute `https://` URLs only, at most 1000 and 500 characters. Anything else
    (`http:`, `data:`, `javascript:`, relative) is rejected.
  - `phone`: at most 40 characters: digits, spaces and `+ - ( ) .`.
- `ItineraryInput` defaults them (`null`, `''`, `''`); `ItineraryPatch` makes them optional. Express the
  https and phone rules as schema checks that survive `z.toJSONSchema` (regex or URL schema rather than a
  bare `refine`), so the MCP tool's published schema shows them.
- Backups: export writes them; import accepts files without them (older backups) and defaults them.
- MCP `upsert_itinerary_item` takes `ItineraryInput` directly, so it accepts the three fields once the schema
  has them. A later import that omits them doesn't clear them: `givenFields` already skips empty values. The
  same rule means the agent can set or replace a photo but never clear one; a wrong photo is cleared in the
  form ★.

### Trip page ★

```
┌────────────────────────────────┐
│  TripHero (as today)            │
├────────────────────────────────┤
│ ┌────────────────────────────┐ │
│ │                            │ │
│ │       hotel photo 16:9     │ │
│ │ 今晚 · 第 1 晚，共 3 晚       │ │
│ │ Example Grand Hotel         │ │
│ └────────────────────────────┘ │
│  退房 2/16 11:00 · 确认号 ABC1…  │
│  [ 地图 ]  [ 电话 ]  [ 网站 ]     │
├────────────────────────────────┤
│ 行程                         12 │
│ ✈  JFK → DEN   2/13 08:00 · UA 1234  │
│ ▣  Example Grand …  2/13 → 2/16 · 3 晚    │
└────────────────────────────────┘
```

- **Stay card** between the hero and the 行程 card.
  - Which stay, judged in the hotel's zone (`startTz` / `endTz`):
    - inside a stay (after check-in, before check-out): 今晚 · 第 n 晚，共 N 晚; on the check-out day,
      今天退房 · 11:00;
    - otherwise, the next stay that starts within the trip: 下一站 · 2/13 入住 (including the gap between a
      morning check-out and an afternoon check-in on the same day, and the days before the trip starts);
    - after the last check-out, or no stays: no card.
    - Two stays overlapping in time: the one checked into most recently.
    - Stays without a check-in or check-out time never get the card; their rows keep today's line (whatever time
      and address there is).
  - Photo with a bottom scrim; name and the status line in white on the photo (4.5:1 contrast against the
    scrim). Below the photo: check-in or check-out time, confirmation number (tap to copy, toast 已复制),
    and 地图 / 电话 / 网站 buttons, each hidden when there's nothing for it.
  - Tapping the card (outside the buttons) opens the stay page.
- **Stay rows in 行程**: a 52 × 52 rounded photo instead of the bed icon (the icon stays as the fallback);
  second line `2/13 → 2/16 · 3 晚` (the address moves to the stay page). Tapping a stay row opens the stay
  page; other rows keep opening the edit form.

### Stay page ★ (`/trips/:id/stays/:itemId`)

```
┌────────────────────────────────┐
│ ‹                         编辑  │  ← on the photo
│                                │
│          hotel photo 4:3        │
├────────────────────────────────┤
│ Example Grand Hotel               │
│ 1 Example St, Denver, CO          │
│ ┌───────────────┬──────────────┐ │
│ │ 入住            │ 退房           │ │
│ │ 2/13 周六 15:00  │ 2/16 周二 11:00  │ │
│ └───────────────┴──────────────┘ │
│ 3 晚 · Citi Travel               │
│ 确认号 ABC123XYZ         [复制]   │
│ [ 地图 ]  [ 电话 ]  [ 网站 ]       │
│ 备注 …                           │
└────────────────────────────────┘
```

- Times use the existing local-time formatting in the hotel's zone, like the itinerary rows.
- 地图 opens Apple Maps on iPhone and Mac (`https://maps.apple.com/?q=<name>&address=<address>`), Google Maps
  elsewhere. 电话 is a `tel:` link. 网站 opens the site (the Mac app already sends outside links to the
  default browser).
- 编辑 opens today's form. Wide screens: photo and facts side by side, or the photo at the top with a capped
  height; builder's choice within the existing tokens.

### Form ★

- For stays, three more fields: 照片链接 (with a live preview; when it doesn't load: 这个链接打不开图片),
  电话, 网站.

### Where photos come from ★

- trip-prep skill, 导入预订, hotel rows: "find the hotel's official property page on the brand's own site
  (hilton.com, marriott.com, mgmresorts.com, caesars.com …); save its main photo URL (the page's `og:image`
  or its first large photo), phone and website. If you can't be sure the page is that exact property, leave
  them empty and say so in the report."
- A new skill section 配照片: for stays in a trip that have no photo, do the same, then report a table
  (hotel, photo found or not, source page).
- By hand: paste a photo link in the form.

### Fallback look ★

- No photo, or the photo fails to load: a gradient in the trip theme's colours with the bed icon. No emoji.
- Images: `loading="lazy"`, `decoding="async"`, `referrerpolicy="no-referrer"`, fixed aspect-ratio box,
  `object-fit: cover`, `alt` = hotel name.

### Testing

- Schemas: https only, lengths, phone characters; old backups still import.
- Which stay the card shows: inside a stay; check-out day before and after check-out time; the gap between
  back-to-back stays; before the trip; after the trip; hotel zone different from the device zone.
- Nights count across a DST change.
- Components: row photo and fallback on load error; the card's states; the stay page's actions (`tel:`,
  Maps link per platform, copy); the form preview.
- Worker: create and patch with the new fields; MCP upsert passes them through and keeps them when a later
  import omits them.
- Screenshot script: new shots `trip-stay` (trip page during a stay) and `stay` (stay page). The existing
  probes (overflow, 44px targets, labels, headings, contrast) must pass in light and dark.

### Release

- Remote migration, then deploy. The Mac app loads the live site, so its pages need no rebuild; its 助手 bundles
  the trip-prep skill, so it only learns 配照片 after `npm run mac:install`. Copies of the skill in
  `~/.claude/skills` or `~/.agents/skills` need copying again too.
- Then fill existing stays with photos through the agent and show the result.

## Later: the 酒店网站 window in the Mac app (needs its own go-ahead)

- 文件 → 从酒店网站导入… opens a window with its own web view and buttons for Hilton, Marriott, Hyatt, IHG,
  MGM, Caesars and "other address". Logins stay in the app's own cookie store.
- On a reservation page, the toolbar's 导入这个预订 reads the page on the Mac (structured data on the page
  first, then Hilton-specific reading) and hands the result to the main window, which shows a confirm sheet:
  which trip (by dates), which stay it matches (by confirmation number, else same hotel and overlapping
  dates), update or add.
- Building it needs the owner logged in to Hilton once, to see the reservation page's structure.

## Left to the builder

- Component boundaries, exact sizes and the scrim within the existing tokens, test layout. Follow the
  project's patterns: Testing Library through `renderApp`, Chinese test names, 44px targets, every theme in
  light and dark, the screenshot script.
- Whether the stay page is its own route component or a view mode of the itinerary page.
