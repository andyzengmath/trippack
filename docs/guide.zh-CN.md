# TripPack 旅行准备清单

按行程自动生成打包清单的网页 App，可以添加到 iPhone 主屏幕使用。还有一个 Mac 版（见「Mac 版」）。Claude Code、Codex 等 agent 也能读写行程（见「Agent」）。

- 每趟行程按它的信息套用「模块」，生成清单。例如：
  - 滑雪就带上滑雪装备；
  - 出国就带护照；
  - 坐飞机就有值机待办；
  - 住 Airbnb 有厨房就带做饭的东西。
- 清单按类别分组，一项一项打勾。几个人同行时，可以切换"我是谁"。
- 回程有退房检查：去程带来的东西都装回去了吗？
- 这趟临时加的东西可以「记进模块」，下一趟同类行程自动带上。
- 页面颜色跟着行程走：滑雪是雪山，回国是登机牌，其他是默认的青绿色。

技术上是一个 Vite 项目：React 单页前端和 Hono 写的 Cloudflare Worker 后端一起构建，数据存在 Cloudflare D1。用 passkey（Face ID / Touch ID）登录，没有密码。

## 本地开发

需要 Node 22.18 或更新（直接运行 `.ts` 脚本），以及 Microsoft Edge（截图脚本要用）。

```bash
npm install
cp .dev.vars.example .dev.vars
cp wrangler.example.jsonc wrangler.jsonc    # 自己的配置，不进 git
npm run db:migrate:local    # 建本地 D1 表
npm run dev                 # http://localhost:5173
npm test                    # 前端 + Worker 全部测试
npm run typecheck
```

- 本地登录：开发环境有 `/api/dev/login`，`.dev.vars` 里设了 `DEV_MODE=1`。
- 本地生成样例行程：`POST /api/dev/sample-data`。
- 截图脚本 `scripts/screenshots.ts` 会自动做这两步。

其他脚本：

| 命令 | 作用 |
|---|---|
| `npm run screenshots` | 开着 `npm run dev` 时运行。用 Edge 给每个页面截手机 / 桌面 × 浅色 / 深色 4 张图，再在 320、375、横屏、平板尺寸上跑探针（溢出、44px、emoji、标签、标题层级、间距）。结果在 `screenshots/index.html` 和 `screenshots/report.json`，有问题时退出码为 1 |
| `npm run icons` | 重新生成 `public/icons/` 下的 App 图标，以及 Mac 版图标 `mac/Resources/AppIcon.icns` |

## 部署到 Cloudflare

只需要做一次。

1. **登录 Cloudflare**：在终端运行 `npx wrangler login`，在浏览器里授权。新账号如果要先选 workers.dev 子域名，在 Cloudflare 后台选好。`npx wrangler whoami` 能看到账号就对了。
2. **建数据库**：
   1. 运行 `npx wrangler d1 create trippack`，把输出里的 `database_id` 填进 `wrangler.jsonc`。
   2. 运行 `npm run db:migrate:remote`。
3. **部署**：运行 `npm run deploy`，输出里有网址 `https://trippack.<子域名>.workers.dev`。
4. **设置 setup token**：
   1. 生成一个随机 token：

      ```bash
      node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
      ```

   2. 运行 `npx wrangler secret put SETUP_TOKEN`，把 token 粘贴进去。
   3. 先部署、后设 token 是有意的：没有 token 时 setup 接口一律返回 403。
5. **线上检查**：
   - `curl -s https://<网址>/api/health` 应该返回 `{"ok":true}`。
   - `curl -s -o /dev/null -w '%{http_code}' -X POST -H 'x-trippack: 1' https://<网址>/api/dev/login` 应该返回 `404`，因为线上没有开发接口。
6. **在 iPhone 上开始用**：
   1. 用 Safari 打开 `https://<网址>/setup?token=<token>`，填名字，用 Face ID 创建 passkey。
   2. 点"分享 → 添加到主屏幕"，以后从主屏幕打开。
   3. 其他设备，或者家里另一位主人，到「设置 → 邀请」生成链接。链接要在 Safari 或 Chrome 里打开：在微信等 App 里直接点开的是 App 自带的浏览器，用不了 passkey，页面会提示换浏览器。

以后更新：运行 `npm run deploy`。有新的迁移文件时，先运行 `npm run db:migrate:remote`。

## 备份

- 导出：「设置 → 备份 → 导出备份」下载一个 JSON，里面是全部模块和行程，不包含主人和 passkey。
- 导入：导入会整体替换现在的模块和行程；文件有问题时原数据不变。

## Mac 版

`mac/` 里是一个 Mac App（`TripPack.app`）。窗口里显示的就是线上的 TripPack，数据和手机完全一样；网页更新后 Mac 版自动是新的，不用重新打包。需要 macOS 14 或更新，以及 Command Line Tools（Swift 6），不需要 Xcode。

- **先填网址**：把 `https://<网址>` 写进 `mac/server-url.local`（一行，不进 git），构建时会写进 App。不填的话，App 打开的是本地的 `http://localhost:5173`。
- **构建和安装**：`npm run mac:install`，会装到「应用程序」。只构建不安装：`npm run mac:build`，结果在 `mac/dist/TripPack.app`。
- **第一次登录**：在手机上打开 TripPack →「设置 → 在另一台设备登录」，复制链接，粘贴到 Mac 版登录页，点「登录」。链接用一次就失效，之后 Mac 一直保持登录（90 天内打开过就自动续期）。
- **为什么不用 passkey**：App 里的网页要用 passkey，得有付费的 Apple 开发者账号给 App 签名并绑定域名，自己打包的 App 做不到，所以用一次性的设备链接代替。
- **Mac 丢了**：在手机上「设置 → 退出其他所有设备」，除了正在用的这台，其他设备都要重新登录。
- **快捷键**：⌘N 新建行程，⌘1 行程，⌘2 模块，⌘, 设置，⌘R 重新载入，⌘J 助手，⌘[ / ⌘] 后退 / 前进。
- **助手**：点标题栏右边的「助手」或按 ⌘J，右边会出来一个聊天框。它用的是这台 Mac 上装好的 Claude Code 或 Codex，所以要先装好其中一个、在终端里登录过；两个都装了就在聊天框顶上选。
  - 能做的事和「Agent」一节一样：读写行程、导订票邮件（邮箱要先按「连邮箱」连好）、补漏。不能删东西。
  - 第一条消息会带上当前页面，在某趟行程页上说「这趟」它就知道是哪趟。「新对话」从头开始。
  - 它改了行程，页面会自动刷新。
  - 第一次打开时会自动新建一把叫「Mac 聊天框」的密钥，存在「钥匙串」里；在「设置 → Agent 连接」能看到、能撤销。撤销以后再发消息，聊天框会显示「连接已失效」，点「重新连接」会新建一把。
  - 每次重新安装 App 后第一次用，macOS 可能会问能不能读取钥匙串里的这把密钥，输入登录密码，点「始终允许」。
  - 不需要按「Agent」一节配置 Claude Code 或 Codex：聊天框每次自己带上 TripPack 的工具和说明，也不会用到你给它们配的其他 MCP。
- **备份**：导出的文件存到「下载」文件夹，并在 Finder 里选中；第一次导出时 macOS 可能会问能不能访问「下载」文件夹，点允许。导入时会弹出选文件的窗口。
- **开发时连本地**：
  - 运行 `defaults write com.andyzeng.trippack ServerURL http://127.0.0.1:5173`，再打开 App；
  - 用完运行 `defaults delete com.andyzeng.trippack ServerURL`；
  - 也可以不装 App，直接 `TRIPPACK_URL=http://127.0.0.1:5173 swift run --package-path mac TripPack`。
- **测试**：
  - `npm run mac:test`。
  - `mac/dist/TripPack.app/Contents/MacOS/TripPack --smoke` 会打开一次 App，检查页面能加载、助手能应答，然后退出：0 表示正常，2 表示连不上，3 表示助手没应答，1 表示超时。
  - 不开窗口试一轮助手：`TRIPPACK_URL=http://127.0.0.1:5173 TRIPPACK_TOKEN=tpk_… TRIPPACK_SKILL=agent/skills/trip-prep/SKILL.md swift run --package-path mac TripPack --agent-probe claude "列出我的行程"`（`claude` 可以换成 `codex`）。每行打印一个聊天框会收到的事件，结束时 0 表示正常，1 表示出错或密钥无效。

## Agent

TripPack 有一个 MCP 接口 `https://<网址>/mcp`，Claude Code、Codex 等 agent 可以通过它读写行程：
- 把订票邮件里的机票、酒店、租车导进行程；
- 给酒店配上官网的照片、电话和网址；
- 按目的地补漏；
- 行后复盘。

agent 能看、能加、能改，但没有删除工具，要删的东西还是在 app 里删。用法写在 `agent/skills/trip-prep/SKILL.md`（skill）和 `agent/AGENTS.md`（简版）里。

在 Mac 版里不用配置，直接用「助手」（见「Mac 版」）。下面是在终端里的 Claude Code、Codex 里用的配置方法。

「助手」为了安全锁得比终端里紧：只能用 TripPack 的工具和上网，不能运行命令、不能读文件，也不会加载你自己装的其他 MCP。所以读邮件目前只有一条路：选 Codex，它只开了 Gmail 的只读工具（搜索、读邮件、读附件），不能发、删、转发。Claude 在「助手」里看不到 claude.ai 的连接器；Outlook.com / Hotmail 的邮件请在终端的 Claude Code 里导入（见下面第 5 步），或者转发到 Gmail，或者把邮件正文贴进聊天框。

1. **新建密钥**：
   1. 在 TripPack「设置 → Agent 连接」填一个名称，比如 Claude Code；
   2. 点「新建密钥」，复制 `tpk_` 开头的密钥。

   密钥只显示这一次，能读写全部行程，不要贴到聊天或代码里。不用了或者泄露了，就在同一个地方点它旁边的按钮撤销。
2. **Claude Code**：
   ```bash
   claude mcp add -s user --transport http trippack https://<网址>/mcp --header "Authorization: Bearer tpk_…"
   mkdir -p ~/.claude/skills && cp -R agent/skills/trip-prep ~/.claude/skills/
   ```
   - `-s user` 让所有目录都能用；不加的话，只在当前目录能用。
   - 密钥会存进 `~/.claude.json`。
3. **Codex**：
   ```bash
   echo 'export TRIPPACK_TOKEN=tpk_…' >> ~/.zshrc    # 然后开一个新终端
   codex mcp add trippack --url https://<网址>/mcp --bearer-token-env-var TRIPPACK_TOKEN
   mkdir -p ~/.agents/skills && cp -R agent/skills/trip-prep ~/.agents/skills/
   ```
   Codex 的配置里只记环境变量的名字，不记密钥本身。
4. **检查**：在 Claude Code 里输入 `/mcp`，或者运行 `codex mcp list`，能看到 `trippack` 就接上了。也可以直接问「TripPack 里有几趟行程」。
5. **连邮箱**：agent 要读订票邮件，得先连上邮箱。这一步在 Claude / ChatGPT 账号里做，不在 TripPack 里。
   - **Claude Code**：用 claude.ai 账号登录时，在 claude.ai 连好的连接器会自动出现在 Claude Code 里，`/mcp` 里标着 claude.ai。
     - Gmail：在 [claude.ai 的连接器设置](https://claude.ai/customize/connectors) 里连 Gmail。
     - Outlook.com / Hotmail：连「Microsoft 365」，选个人账号（Personal account）。
       - 要在网页版 Claude 上连；
       - Free、Pro、Max、Ultra 都支持，不需要管理员。
     - 用 `ANTHROPIC_API_KEY` 等 API 密钥登录时，不会加载这些连接器。
   - **Codex**：用 ChatGPT 账号登录。
     - Gmail：在 Codex 里输入 `/plugins`，装 Gmail，按提示连上 Google 账号。
     - Outlook：ChatGPT 的 Outlook 应用只支持工作或学校账号，个人的 Outlook.com / Hotmail 连不上。这类邮箱请用 Claude Code。
6. **用法**：在 Claude Code 或 Codex 里直接说，比如：
   - 「把我下周滑雪的机票和酒店导进 TripPack」
   - 「给这趟的酒店配上照片」
   - 「看看我日本那趟还缺什么」
   - 「滑雪回来了，帮我复盘一下」

   agent 加东西之前会先列给你看，你同意了才加。同一封邮件导两次不会多出一份，因为按确认号去重。

本地开发时也能连：在本地的设置页新建密钥，把上面的网址换成 `http://127.0.0.1:5173/mcp`。

## 分期

**第 1 期（现在这一版）**

- 新建行程，两步：
  1. 填名称、日期、目的地、同行的人、标签；
  2. 按建议开关模块，生成清单。
- 行程页：
  - 今晚住的酒店（或者下一家）：照片、第几晚、退房时间、确认号（点一下复制）、地图 / 电话 / 网站；
  - 行程项（航班、住宿、租车等，时间按各自时区）；
  - 出发前的待办和要买的；
  - 按类别分组的行李，带"只看没装的"开关；
  - 回程。
- 住宿页：点一家酒店打开，有大照片、入住和退房时间、确认号、备注。
  - 照片、电话、网站可以让 agent 从酒店官网找，也可以在「编辑」里自己贴；
  - 照片只存链接，从酒店网站直接加载；打不开时换成占位图。
- 添加：输入名称按回车就加上，面板不关，可以接着加。
  - 模块里有的名字自动用它的类别和份数，边打字边出建议，点一下就加；
  - 可以粘贴一串（每行一样，或用「、」隔开）；
  - 已经在清单里的不会重复加，刚加的可以撤销；
  - 「更多设置」打开完整表单。模块页的添加也一样。
- 长按（或右键、"编辑"开关）编辑一项：这次不带、要买、待定、谁带、记进模块。删除和"这次不带"可以撤销。
- 退房检查页。
- 模块库：规则（全部满足 / 任一满足）、默认份数和可见、自定义类别、模块里的东西。
- 情景主题：滑雪、回国、默认；浅色、深色都有；适配刘海和底部手势区。
- 设置：
  - 主人和 passkey 管理；
  - 邀请另一位主人或另一台设备；
  - 长途飞行阈值和家所在国家；
  - JSON 备份；
  - 退出其他所有设备。
- Mac 版：打包好的 `TripPack.app`，用设备链接登录。

**第 2 期**

- 分享链接给朋友；朋友可以打勾、认领全队的东西。
- 服务端按可见性过滤（私人的东西别人看不到）。
- 多人同步。
- "所有人"视图。
- 常一起玩的人名单。

**第 3 期**

- 给 Claude Code / Codex 等 agent 用的 MCP 接口和 API token。
- 让 agent 读订票邮件，自动建行程、加航班和酒店。
- Mac 版的「助手」聊天框，用这台 Mac 上的 Claude Code 或 Codex。

**第 4 期**

- 行后复盘。
- 多段行程（换地方）和每段的退房检查。
- 照上次那趟复制。
- "上次带了这次没有"。
- 离线只读。
- 导入以前的 Google Docs 清单。
