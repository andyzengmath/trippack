import Foundation
import Testing
import TripPackCore

@Test func tripPackToolsAreTranslated() {
  #expect(toolSummary(name: "mcp__trippack__upsert_itinerary_item", input: ["item": ["title": "UA 1234"]])! == ("添加或更新行程项「UA 1234」", true))
  #expect(toolSummary(name: "mcp__trippack__upsert_itinerary_item", input: ["item": ["vendor": "Hertz"]])! == ("添加或更新行程项「Hertz」", true))
  #expect(toolSummary(name: "mcp__trippack__create_trip", input: ["name": "东京"])! == ("新建行程「东京」", true))
  #expect(toolSummary(name: "mcp__trippack__add_items", input: ["items": [["name": "a"], ["name": "b"]]])! == ("添加清单项 2 项", true))
  #expect(toolSummary(name: "mcp__trippack__list_trips", input: [:])! == ("查看行程列表", false))
  #expect(toolSummary(name: "mcp__trippack__get_module", input: [:])! == ("读取模块", false))
  #expect(toolSummary(name: "mcp__trippack__set_check", input: [:])! == ("打勾", true))
  // A tool added to the server later still counts as a write, so the page refreshes.
  #expect(toolSummary(name: "mcp__trippack__archive_trip", input: [:])! == ("trippack：archive_trip", true))
  #expect(toolSummary(name: "mcp__gmail__search_emails", input: [:])! == ("gmail：search_emails", false))
  #expect(toolSummary(name: "WebSearch", input: ["query": "Denver 天气"])! == ("上网搜索：Denver 天气", false))
  #expect(toolSummary(name: "WebFetch", input: ["url": "https://www.united.com/en/us/fly"])! == ("打开网页：www.united.com", false))
  #expect(toolSummary(name: "SomethingElse", input: [:])! == ("SomethingElse", false))
  #expect(toolSummary(name: "ToolSearch", input: [:]) == nil)
}

@Test func findsAgentsOutsidePath() {
  let home = URL(fileURLWithPath: "/Users/x")
  let exists: Set<String> = ["/Users/x/.local/bin/claude", "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex"]
  #expect(locateAgent(.claude, path: "/usr/bin:/bin", home: home, isExecutable: exists.contains)?.path == "/Users/x/.local/bin/claude")
  #expect(
    locateAgent(.codex, path: "/usr/bin:/bin", home: home, isExecutable: exists.contains)?.path
      == "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex")
  #expect(locateAgent(.claude, path: "/opt/x/bin", home: home, isExecutable: { $0 == "/opt/x/bin/claude" })?.path == "/opt/x/bin/claude")
  #expect(locateAgent(.codex, path: "", home: home, isExecutable: { _ in false }) == nil)
}

@Test func pathWinsOverFixedLocations() {
  let home = URL(fileURLWithPath: "/Users/x")
  let exists: Set<String> = ["/Users/x/.local/bin/codex", "/opt/x/bin/codex", "/Applications/Codex.app/Contents/Resources/codex"]
  #expect(locateAgent(.codex, path: "/usr/bin:/opt/x/bin", home: home, isExecutable: exists.contains)?.path == "/opt/x/bin/codex")
  #expect(locateAgent(.codex, path: "/usr/bin", home: home, isExecutable: exists.contains)?.path == "/Applications/Codex.app/Contents/Resources/codex")
}

private let mcpURL = URL(string: "https://trippack.example.workers.dev/mcp")!

@Test func claudeInvocationIsLockedToTripPackAndTheWeb() {
  let mcpConfig =
    #"{"mcpServers":{"trippack":{"type":"http","url":"https://trippack.example.workers.dev/mcp","headers":{"Authorization":"Bearer ${TRIPPACK_TOKEN}"}}}}"#
  let base = [
    "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
    "--strict-mcp-config", "--tools", "WebSearch,WebFetch,ToolSearch",
    "--permission-mode", "dontAsk", "--allowedTools", "mcp__trippack,WebSearch,WebFetch,ToolSearch",
    "--mcp-config", mcpConfig, "--append-system-prompt", "说明",
  ]
  let new = agentInvocation(.claude, sessionId: nil, mcpURL: mcpURL, token: "tpk_x", instructions: "说明")
  #expect(new.arguments == base)
  #expect(new.environment == ["TRIPPACK_TOKEN": "tpk_x"])
  #expect(!new.arguments.joined().contains("tpk_x"))
  let resumed = agentInvocation(.claude, sessionId: "s1", mcpURL: mcpURL, token: "tpk_x", instructions: "说明")
  #expect(resumed.arguments == base + ["--resume", "s1"])
}

@Test func codexInvocationIsLockedDown() {
  let gmail = "apps.connector_2128aebfecb84f64a069897515042a44"
  let lock = [
    "--disable", "shell_tool", "--disable", "unified_exec", "--disable", "view_image", "--disable", "computer_use",
    "--disable", "browser_use", "--disable", "browser_use_external", "--disable", "in_app_browser",
    "--disable", "image_generation", "--disable", "multi_agent", "--disable", "plugins", "--disable", "goals",
    "--disable", "tool_suggest", "--disable", "skill_mcp_dependency_install",
    "-c", "agents.enabled=false", "-c", "skills.include_instructions=false", "-c", "skills.bundled.enabled=false",
    "-c", "mcp_servers.node_repl.enabled=false",
    "-c", "apps._default.enabled=false", "-c", "apps._default.destructive_enabled=false",
    "-c", "apps._default.open_world_enabled=false",
    "-c", "\(gmail).enabled=true", "-c", "\(gmail).default_tools_enabled=false",
    "-c",
    #"\#(gmail).tools={ "gmail.search_threads" = { enabled = true }, "gmail.get_thread" = { enabled = true }, "gmail.get_message" = { enabled = true }, "gmail.read_attachment" = { enabled = true } }"#,
    "-c", #"mcp_servers.trippack.url="https://trippack.example.workers.dev/mcp""#,
    "-c", #"mcp_servers.trippack.bearer_token_env_var="TRIPPACK_TOKEN""#,
    "-c", #"mcp_servers.trippack.default_tools_approval_mode="approve""#,
  ]
  let head = ["--json", "--skip-git-repo-check", "-c", #"sandbox_mode="read-only""#, "-c", #"approval_policy="never""#]
  let new = agentInvocation(.codex, sessionId: nil, mcpURL: mcpURL, token: "tpk_x", instructions: "说明")
  #expect(new.arguments == ["exec"] + head + lock + ["-"])
  #expect(new.environment == ["TRIPPACK_TOKEN": "tpk_x"])
  // `exec resume` has no -s flag, so the sandbox goes through -c on both; the thread id comes last, before stdin.
  let resumed = agentInvocation(.codex, sessionId: "t-1", mcpURL: mcpURL, token: "tpk_x", instructions: "说明")
  #expect(resumed.arguments == ["exec", "resume"] + head + lock + ["t-1", "-"])
}

@Test func promptsCarryInstructionsOnlyWhereNeeded() {
  #expect(agentPrompt(.codex, isNew: true, instructions: "说明", context: "当前行程：X", text: "导入") == "说明\n\n当前行程：X\n\n导入")
  #expect(agentPrompt(.codex, isNew: true, instructions: "说明", context: nil, text: "导入") == "说明\n\n导入")
  #expect(agentPrompt(.codex, isNew: false, instructions: "说明", context: "当前行程：X", text: "导入") == "导入")
  #expect(agentPrompt(.claude, isNew: true, instructions: "说明", context: "当前行程：X", text: "导入") == "当前行程：X\n\n导入")
  #expect(agentPrompt(.claude, isNew: true, instructions: "说明", context: "", text: "导入") == "导入")
  #expect(agentPrompt(.claude, isNew: false, instructions: "说明", context: "当前行程：X", text: "导入") == "导入")
}
