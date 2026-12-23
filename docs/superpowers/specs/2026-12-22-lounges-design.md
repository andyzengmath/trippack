# Lounge picks by card at departure and connection airports — design

Date: 2026-12-22 · Status: **proposed, not approved yet**. Product calls made while drafting are marked ★.
Reviewed 2026-12-22: Centurion connection rule, ranking and who is on a flight corrected.

## Why

Frequent flyers often hold more than one card with lounge access. For every departure and every connection on a
trip, TripPack should say which lounge to use, so nobody has to check several apps and remember which card lets
a companion in for free.

## What's there today

- Flights are itinerary items: flight number in `title` (e.g. `UA 2749`), `fromPlace` / `toPlace` (an airport
  code, sometimes with a city, e.g. `DEN 丹佛`), local times with IANA zones, countries, `travelerIds`
  (`null` = everyone on the trip). The column exists, but nothing sets it: the API and the form always store
  `null`, so today every flight counts as everyone. No terminal or gate.
- Settings are account-wide (`longFlightHours`, `homeCountry`); nothing is stored per person.
- Travelers can be linked to owner accounts (`ownerId`). A traveler added before their account existed stays
  unlinked, and there is no way to link one later.
- The local agent (Mac 助手, Claude Code, Codex) can search and read the web and writes through MCP; the
  trip-prep skill holds its instructions.

## What the research shows

Checked 2026-12-22. Official pages where marked, otherwise dated third-party guides; the agent re-checks
against official pages when it fills data.

- **Card rules.**
  - Amex Platinum: Centurion Lounges on any airline, entry within 3 hours of departure, or within 5 hours on a
    connection (since July 8, 2026); companions $50 per
    adult, $30 per child (2–17), free after $75k spend in a year, and they must be on the same flight. Delta
    Sky Club only when flying Delta that day (10 visits a year). Priority Pass lounges after a one-time
    enrolment, no Priority Pass restaurants (dropped 2019). Escape Lounges and Plaza Premium are also in the
    Amex collection.
  - Chase Sapphire Reserve: Chase Sapphire Lounges with 2 companions free; Priority Pass lounges with 2
    companions free; no Priority Pass restaurants since July 1, 2025. Air Canada Maple Leaf lounges when
    flying Star Alliance (out of scope for now).
  - So Priority Pass Select from either card means lounges only.
- **What real airports look like** (three were researched; the facts go in as data, not in this document):
  - the best lounge for the cards can be in another concourse, sometimes past a second security check, so
    location has to count in the ranking;
  - lounges close for a year or more for expansion while guides still list them as open;
  - Chase Sapphire Lounges stopped taking Priority Pass in Aug 2026;
  - some large airports have no Priority Pass lounge at all, only restaurants, which these cards don't cover.
- Lounges close, move and leave networks often, so every entry needs a "checked on" date and a source.

## Goals

- For each departure and each connection on a trip, show the best lounge for the people on that flight, plus
  the other options.
- For each option: where it is (terminal, concourse, nearest gate, how to get there), hours and whether it's
  open in that window, which card gets you in, what companions cost, and when it was checked, with a link to
  the source.
- Cards are set once, per person, in Settings.
- The agent fills and refreshes lounge data for the airports on upcoming trips, with no deploy needed.

## Non-goals

- Live crowding, capacity or waiting times; lounge reservations; day passes.
- Lounges by airline status or ticket class (United Club, Polaris, Admirals Club…), arrival lounges,
  restaurants.
- A worldwide lounge directory: only airports on saved trips.
- Editing lounge entries in the app: the agent maintains them ★.
- Lounges and cards in the backup file: lounges can be re-researched, and owners' passkeys and settings
  aren't in backups either ★.

## Anti-goals

- Recommending a lounge that's closed, or one the cards don't open (one that's being expanded; a
  Sapphire Lounge through Priority Pass).
- Sending someone where they can't get back from in time on a short connection.
- Hiding uncertainty: data that is old, or a lounge with unknown hours, looks different.

## Approaches

1. **A lounge list inside TripPack plus automatic picks — chosen ★.** A lounge table per airport that the
   agent fills and refreshes through two new MCP tools; cards per person in Settings; the trip page works out
   the picks from flights, cards, times and companions. Always on the phone, follows flight changes, data
   reused across trips. Costs: a table, two MCP tools, UI, and data upkeep by the agent.
2. **The agent writes picks into each trip as text.** Smallest, always freshly researched. But plain text,
   goes stale when flights change, and needs an agent run for every trip.
3. **Lounge data built into the app's code.** Needs no agent, but goes stale silently and every correction
   needs a deploy.

## Design

### Data ★

- `lounges` table, one row per lounge:
  - `airport` (IATA, upper case) and `name`, unique together;
  - `network`: `centurion` | `sapphire` | `priority_pass` | `sky_club` | `escape` | `plaza_premium` | `other`;
  - `terminal`, `concourse`, `location` (Chinese, e.g. `二楼，D1 登机口附近`), `reach` (how to get there,
    e.g. `从 D50–D58 步行约 10 分钟`; optional);
  - `hours` text for display (e.g. `每天 5:00–23:00`), plus `opensMin` / `closesMin` (minutes after local
    midnight; `closesMin < opensMin` means it closes after midnight; both null when unknown);
  - `status`: `open` | `temporarily_closed` | `closed`, and `statusNote` (e.g. `扩建中，预计 2027 年底重开`);
  - `access`: list of `{ program, airline? }`, e.g. Centurion `[{ program: 'amex_platinum' }]`, The Club
    `[{ program: 'priority_pass' }]`, Sky Club `[{ program: 'amex_platinum', airline: 'DL' }]`;
  - `notes` (e.g. `Priority Pass 限 3 小时，满员时限流`), `sourceUrl` (https), `checkedAt` (YYYY-MM-DD).
- Programs: `amex_platinum`, `chase_sapphire_reserve`, `priority_pass`. A lounge whose access lists
  `priority_pass` also opens to the two cards (both include Priority Pass Select; Amex needs the one-time
  enrolment, shown as a note).
- Cards per owner: each person ticks their own in Settings. Builder picks the storage (a small per-owner
  table, or per-owner settings keys). Travelers not linked to an owner have no cards and count as companions.
- The trip page loads lounges for its airports from a new cookie-auth endpoint (for example
  `GET /api/lounges?airport=LAS&airport=DEN`), not inside `TripDetail`, so trip payloads and `get_trip` stay
  as they are; the owners' cards come with the owner list or their own endpoint ★.
- Companion rules live in code with their own checked date, because they belong to the card, not the lounge:

  | Lounge network | Opened by | Companions |
  |---|---|---|
  | Centurion | Amex Platinum | $50 per adult, $30 per child, free after $75k yearly spend; same flight |
  | Sky Club | Amex Platinum, Delta flights only | $50 each; uses one of 10 yearly visits |
  | Sapphire | Sapphire Reserve | 2 free |
  | Priority Pass | Sapphire Reserve | 2 free |
  | Priority Pass | Amex Platinum, or Priority Pass alone | depends on the membership: shown as "看会员规则" |
  | Escape, Plaza Premium | Amex Platinum | shown as "看会员规则" |

### Working out the picks ★ (pure shared code)

- Flights with a start time, sorted by start time. Each gives a stop at its departure airport:
  - **connection** when the previous flight lands at the same airport 0–12 hours earlier; window = landing
    to departure;
  - **departure** otherwise; window = the 3 hours before departure.
- Airport code: the whole value when it's 3 letters, else an all-capitals 3-letter token (`DEN 丹佛`,
  `Las Vegas (LAS)`). No code → no stop.
- Who's on the flight: `travelerIds`, or everyone when it's `null`. This round has to make it settable: a 谁坐这班
  choice on the flight form (default everyone) and `travelerIds` in the API, MCP and backups. Connections are worked
  out per person, so two people's separate flights are never joined into one connection.
- A lounge is a candidate when its status is `open`, someone on the flight holds a program in its `access`
  (with `airline` matching the flight number's prefix when set), and it's open during part of the window
  (unknown hours count as open, with a note). Centurion: only the last 3 hours before departure count, or the last
  5 on a connection.
- Local time at the airport is the departing flight's `startTz`. Without it, skip the hours check and say
  时间未知 ★.
- Flights that have already left get no lounge line ★.
- Connections under 60 minutes: no pick, just 转机只有 45 分钟，不建议去休息室.
- Order: lounges in the departure concourse, or reachable without leaving security, before the rest; when the
  concourse isn't known, say 登机口未知 and don't rank by distance. Then Centurion and Sapphire; then Escape, Plaza
  Premium and Sky Club; then Priority Pass; then others. Within a group, the one where companions cost least
  comes first, then by name. This needs an optional departure concourse on flights ★.

### UI ★

- In the 行程 card, under each flight row that has a stop, its own tappable line (not nested inside the
  row's link, 44px tall):
  - `休息室 · Centurion Lounge（D1 附近）`
  - or `休息室 · 没有你能用的`, or `休息室 · 还没有 LAS 的资料`.
- Tapping it opens a sheet:

  ```
  LAS 出发 · 2月13日 08:00
  ─────────────────────────────────────
  推荐  Centurion Lounge        Amex Platinum
        D 区二楼，D1 附近 · 每天 5:00–23:00
        从 D50–D58 步行约 10 分钟
        Mia：$50（年消费满 $7.5 万免）
  ─────────────────────────────────────
        Chase Sapphire Lounge   Sapphire Reserve
        1 号航站楼 C 区 · 每天 …
        Mia：免费（可带 2 人）
  ─────────────────────────────────────
        The Club LAS            Priority Pass
        D33 附近 · 每天 5:00–23:30
        限 3 小时，满员时限流
  ─────────────────────────────────────
  核实于 2026-12-22 · 来源
  ```

  - Closed during the window, or `temporarily_closed`: shown last, greyed, with the reason (起飞时已经关门,
    扩建中，预计 2027 年底重开). `closed` entries aren't shown.
  - `checkedAt` older than 90 days: 资料可能过时（核实于 …）.
  - No data: 还没有这个机场的休息室资料 and how to ask the 助手 (on the Mac, a button that opens the 助手
    with 查一下这趟的机场休息室 if the panel supports a preset message; builder's call).
- Settings: a 我的卡 section for the signed-in person with three toggles:
  - Amex Platinum (`Centurion、乘 Delta 时的 Sky Club、Priority Pass（要先开通）`);
  - Chase Sapphire Reserve (`Sapphire Lounge、Priority Pass`);
  - Priority Pass (`其他途径的会员`).
- Phone and Mac, light and dark, every theme, 44px targets.

### Agent ★

- MCP tools:
  - `list_lounges({ airport? })`;
  - `upsert_lounge({ airport, name, … })`: matches airport + name; changes only the fields it's given;
    `checkedAt` required. No delete tool; a wrong or gone lounge is set to `closed`.
- trip-prep skill, new section 五、机场休息室, used when asked and after importing flights:
  - for each departure and connection airport on the trip(s), `list_lounges`; if nothing is there, or it was
    checked more than 90 days ago, research it: official pages first (Amex Centurion location pages and the
    Global Lounge Collection, Chase Sapphire Lounges, Priority Pass lounge pages, the airport's own site);
    use guides only to find leads;
  - record only lounges these cards can open; record status, hours, location, how to get there from the main
    airlines' gates, notes, source and date;
  - report a table per airport.
- First fill after release: the airports on upcoming trips.

### Testing

- Stops: departure vs connection, the 12-hour limit, overnight connections, `DEN 丹佛` style places, flights
  without times, short connections.
- Access: each program, the Delta-only condition, cards per traveler, unlinked travelers as companions,
  companion text.
- Hours: windows inside, outside and across closing time; past-midnight hours; unknown hours; closed
  status; Centurion's 3-hour rule at departure and 5-hour rule on a connection.
- Order of picks, including: same concourse beats free companions in another one; unknown concourse.
- UI: the line under a flight, the sheet's states (recommendation, closed in window, stale, no data), the
  Settings toggles.
- Worker and MCP: lounge validation (IATA, https source, lengths, `checkedAt` date), upsert matching and
  partial updates, cards per owner.
- Screenshot script: `trip-lounges` (a trip with lounge lines) and `lounge-sheet`; probes pass in light and
  dark.

## Left to the builder

- Storage of cards per owner, component boundaries, exact styling within the existing tokens, test layout.
  Follow the project's patterns (Testing Library through `renderApp`, Chinese test names, 44px targets, the
  screenshot script).
- Whether the sheet reuses the existing `Sheet` component as is.
