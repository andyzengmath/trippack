<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.svg">
  <img src="docs/readme/hero-light.svg" width="100%" alt="TripPack. Tell it about the trip. It writes the packing list. A list ticks itself off while the scene changes from a ski trip, to a flight home, to a work trip.">
</picture>

<p align="center">
  A packing list web app for iPhone and Mac, with a door open for your AI agents.<br>
  The interface is in Chinese. <a href="docs/guide.zh-CN.md">完整中文手册</a>
</p>

Every trip needs the same basics, and every trip needs something different. TripPack keeps your things in small modules, such as ski gear, flying or cooking, and builds each list from the ones that fit the trip.

## See it work

<img src="docs/readme/demo.webp" width="100%" alt="Recording of the app: entering a Tahoe ski trip, reviewing the modules it switched on, generating the list, ticking off ski gear, then adding two more items.">

## How a list gets made

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/how-it-works-dark.svg">
  <img src="docs/readme/how-it-works-light.svg" width="100%" alt="A ski tag, a domestic flight, a rental car and an Airbnb each switch on a matching module, and each module adds its items to one list. The abroad module stays off.">
</picture>

Each module has a rule. When the trip matches, its items go on the list, with quantities worked out from the number of days and people. Add something new to one trip and you can save it to a module, so the next trip like it already has it.

## The page dresses for the trip

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/readme/themes-dark.webp">
  <img src="docs/readme/themes-light.webp" width="100%" alt="Three trips on a phone: a ski trip with snowy mountains, a flight home drawn as a boarding pass, and a work trip in teal.">
</picture>

Ski trips get mountains, trips home to China get a boarding pass, and everything else is teal. All three have a light and a dark version.

## What it does

- **Shared trips:** switch between travelers to see who packs what, and assign an item to one person.
- **Before you leave:** to-dos and things to buy have their own card, next to flights, stays and rental cars in local time.
- **Fast adding:** type, press Return, repeat. You can also paste a whole list, and items already on it are not added twice.
- **Checkout check:** before you head back, go through everything you brought and tick it into the bag again.
- **No passwords:** sign in with Face ID or Touch ID.
- **Your data:** export or restore all trips and modules as one JSON file.

Not built yet: share links for friends, live sync between people, trips with several stops, and offline reading.

## Agent

TripPack has an [MCP](https://modelcontextprotocol.io) endpoint at `/mcp`, so Claude Code, Codex and other agents can work on your trips. Ask for things like:

> 把我下周滑雪的机票和酒店导进 TripPack
> *(Import the flights and hotel for next week's ski trip)*

There are 14 tools for reading, adding and editing, and none for deleting. Importing the same booking twice updates it instead of making a copy.

Create a key in the app under 设置 → Agent 连接, then connect:

```bash
claude mcp add -s user --transport http trippack https://<your-host>/mcp --header "Authorization: Bearer tpk_…"
```

The [manual](docs/guide.zh-CN.md#agent) covers Codex, email import and the [`trip-prep` skill](agent/skills/trip-prep/SKILL.md). The Mac app also has a built-in assistant on ⌘J that uses the Claude Code or Codex already on your Mac.

## Run it locally

You need Node 22.18 or newer.

```bash
npm install
cp .dev.vars.example .dev.vars
cp wrangler.example.jsonc wrangler.jsonc
npm run db:migrate:local
npm run dev                  # http://localhost:5173
```

| Command | What it does |
|---|---|
| `npm test` | Runs the web and Worker tests |
| `npm run typecheck` | Checks types |
| `npm run screenshots` | Captures every page in four variants and checks layout (needs Microsoft Edge and a running dev server) |
| `npm run deploy` | Builds and deploys to Cloudflare |
| `npm run mac:install` | Builds the Mac app and installs it (macOS 14 or newer, Swift 6) |

To deploy your own copy, create a D1 database, put its `database_id` in `wrangler.jsonc`, and set a `SETUP_TOKEN` secret. The [manual](docs/guide.zh-CN.md#部署到-cloudflare) has every step. For the Mac app, put your site's address in `mac/server-url.local` before you build it. Both files stay out of git.

## How it is built

```mermaid
flowchart LR
  phone["iPhone or browser<br/>React"] --> worker
  mac["Mac app<br/>Swift, web view"] --> worker
  agent["Claude Code, Codex"] -- "/mcp" --> worker
  worker["Cloudflare Worker<br/>Hono"] --> db[("Cloudflare D1")]
```

| Folder | Contents |
|---|---|
| [`src/web`](src/web) | React app: pages, components, themes |
| [`src/worker`](src/worker) | API, sign-in, MCP endpoint, starter modules |
| [`src/shared`](src/shared) | Rules, quantities and list generation, used by both sides |
| [`mac`](mac) | Mac app and its tests |
| [`agent`](agent) | Instructions and skill for agents |
| [`migrations`](migrations) | Database schema |
