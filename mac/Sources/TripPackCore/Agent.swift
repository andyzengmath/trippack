import Foundation

/// The command-line agents the assistant panel can drive.
public enum AgentKind: String, CaseIterable, Sendable {
  case claude, codex

  public var displayName: String {
    switch self {
    case .claude: "Claude Code"
    case .codex: "Codex"
    }
  }
}

/// What the panel shows while an agent runs, translated from either agent's JSON stream.
public enum AgentEvent: Equatable, Sendable {
  case session(String)
  case text(String)
  case tool(summary: String, writes: Bool)
  case done
  case failed(String)
}

/// The `.failed` message when the agent started but TripPack's MCP server didn't connect (bad token or no network).
/// Neither agent fails its turn for this; it just answers without the tools.
public let tripPackUnavailable = "连不上 TripPack 的工具（密钥失效或网络不通）"

/// The first executable `claude` / `codex`: each PATH directory in order, then the usual install locations. An app
/// opened from Finder only gets the system PATH, so the fixed locations are what usually find it.
public func locateAgent(_ kind: AgentKind, path: String, home: URL, isExecutable: (String) -> Bool) -> URL? {
  let onPath = path.split(separator: ":").map { "\($0)/\(kind.rawValue)" }
  let fixed: [String]
  switch kind {
  case .claude:
    fixed = [
      home.appending(path: ".local/bin/claude").path, home.appending(path: ".claude/local/claude").path,
      "/opt/homebrew/bin/claude", "/usr/local/bin/claude",
    ]
  case .codex:
    fixed = [
      "/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex", "/Applications/Codex.app/Contents/Resources/codex",
      "/opt/homebrew/bin/codex", "/usr/local/bin/codex", home.appending(path: ".local/bin/codex").path,
    ]
  }
  return (onPath + fixed).first(where: isExecutable).map { URL(fileURLWithPath: $0) }
}

public struct AgentInvocation: Equatable, Sendable {
  public let arguments: [String]
  public let environment: [String: String]
}

/// Command-line arguments for one turn; `sessionId` continues an earlier conversation. The token travels only in the
/// environment. Both agents are limited to TripPack's tools plus web reading (and, for Codex, read-only Gmail): no
/// shell, no file access, no other MCP servers.
public func agentInvocation(
  _ kind: AgentKind, sessionId: String?, mcpURL: URL, token: String, instructions: String
) -> AgentInvocation {
  let resume = sessionId.flatMap { $0.isEmpty ? nil : $0 }
  let url = quoted(mcpURL.absoluteString)
  let arguments: [String]
  switch kind {
  case .claude:
    let mcpConfig =
      #"{"mcpServers":{"trippack":{"type":"http","url":\#(url),"headers":{"Authorization":"Bearer ${TRIPPACK_TOKEN}"}}}}"#
    arguments =
      [
        "-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages",
        // Without these, Claude would load and auto-approve the user's own MCP servers.
        "--strict-mcp-config", "--tools", "WebSearch,WebFetch,ToolSearch",
        "--permission-mode", "dontAsk", "--allowedTools", "mcp__trippack,WebSearch,WebFetch,ToolSearch",
        "--mcp-config", mcpConfig, "--append-system-prompt", instructions,
      ] + (resume.map { ["--resume", $0] } ?? [])
  case .codex:
    // Proven live against Codex 0.177.4 and 0.178.0-alpha.5. Re-check the tool list after Codex upgrades: a new
    // tool family that isn't named here would be on.
    let gmail = "apps.connector_2128aebfecb84f64a069897515042a44"
    let gmailReadTools = ["search_threads", "get_thread", "get_message", "read_attachment"]
      .map { #""gmail.\#($0)" = { enabled = true }"# }.joined(separator: ", ")
    let features = [
      "shell_tool", "unified_exec", "view_image", "computer_use", "browser_use", "browser_use_external", "in_app_browser",
      "image_generation", "multi_agent", "plugins", "goals", "tool_suggest", "skill_mcp_dependency_install",
    ]
    let config = [
      "agents.enabled=false", "skills.include_instructions=false", "skills.bundled.enabled=false",
      "mcp_servers.node_repl.enabled=false",
      "apps._default.enabled=false", "apps._default.destructive_enabled=false", "apps._default.open_world_enabled=false",
      "\(gmail).enabled=true", "\(gmail).default_tools_enabled=false", "\(gmail).tools={ \(gmailReadTools) }",
      "mcp_servers.trippack.url=\(url)", #"mcp_servers.trippack.bearer_token_env_var="TRIPPACK_TOKEN""#,
      #"mcp_servers.trippack.default_tools_approval_mode="approve""#,
    ]
    // `exec resume` has no -s flag, so the sandbox is set with -c on both.
    let head = ["--json", "--skip-git-repo-check", "-c", #"sandbox_mode="read-only""#, "-c", #"approval_policy="never""#]
    let lock = features.flatMap { ["--disable", $0] } + config.flatMap { ["-c", $0] }
    arguments =
      resume.map { ["exec", "resume"] + head + lock + [$0, "-"] } ?? (["exec"] + head + lock + ["-"])
  }
  return AgentInvocation(arguments: arguments, environment: ["TRIPPACK_TOKEN": token])
}

/// What goes to the agent's stdin. A new conversation leads with the page context; Codex has no system-prompt flag,
/// so its instructions lead too. Later turns send only the user's text.
public func agentPrompt(_ kind: AgentKind, isNew: Bool, instructions: String, context: String?, text: String) -> String {
  guard isNew else { return text }
  let parts = [kind == .codex ? instructions : nil, context, text].compactMap { $0 }.filter { !$0.isEmpty }
  return parts.joined(separator: "\n\n")
}

private let tripPackTools: [String: (summary: String, writes: Bool)] = [
  "list_trips": ("查看行程列表", false),
  "get_trip": ("读取行程", false),
  "create_trip": ("新建行程", true),
  "update_trip": ("修改行程", true),
  "upsert_itinerary_item": ("添加或更新行程项", true),
  "add_items": ("添加清单项", true),
  "update_item": ("修改清单项", true),
  "set_check": ("打勾", true),
  "list_modules": ("查看模块", false),
  "get_module": ("读取模块", false),
  "upsert_module": ("修改模块", true),
  "add_module_items": ("往模块里加东西", true),
  "promote_item": ("记进模块", true),
  "regenerate": ("重新生成清单", true),
]

/// One line for a tool call, or nil for plumbing the user shouldn't see. Claude names MCP tools
/// `mcp__<server>__<tool>`; the Codex parser builds the same form.
public func toolSummary(name: String, input: [String: Any]) -> (summary: String, writes: Bool)? {
  switch name {
  case "ToolSearch":
    return nil
  case "WebSearch":
    return (labeled("上网搜索", input["query"] as? String), false)
  case "WebFetch":
    let url = input["url"] as? String
    return (labeled("打开网页", url.flatMap { URL(string: $0)?.host() } ?? url), false)
  default:
    break
  }
  let parts = name.components(separatedBy: "__")
  guard parts.count >= 3, parts[0] == "mcp" else { return (name, false) }
  let server = parts[1]
  let tool = parts[2...].joined(separator: "__")
  guard server == "trippack" else { return ("\(server)：\(tool)", false) }
  // A tool added to the server later is treated as a write, so the page refreshes after it.
  guard let known = tripPackTools[tool] else { return ("trippack：\(tool)", true) }
  switch tool {
  case "create_trip":
    return (quotedName(known.summary, input["name"] as? String), true)
  case "upsert_itinerary_item":
    let item = input["item"] as? [String: Any]
    let title = (item?["title"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? item?["vendor"] as? String
    return (quotedName(known.summary, title), true)
  case "add_items":
    let count = (input["items"] as? [Any])?.count
    return (count.map { "\(known.summary) \($0) 项" } ?? known.summary, true)
  default:
    return known
  }
}

private func labeled(_ label: String, _ value: String?) -> String {
  guard let value, !value.isEmpty else { return label }
  return "\(label)：\(value)"
}

private func quotedName(_ label: String, _ name: String?) -> String {
  guard let name, !name.isEmpty else { return label }
  return "\(label)「\(name)」"
}

/// A JSON / TOML basic string: both escape `\` and `"` the same way.
private func quoted(_ s: String) -> String {
  "\"" + s.replacingOccurrences(of: "\\", with: "\\\\").replacingOccurrences(of: "\"", with: "\\\"") + "\""
}
