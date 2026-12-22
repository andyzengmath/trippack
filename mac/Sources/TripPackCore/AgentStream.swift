import Foundation

private func jsonObject(_ line: String) -> [String: Any]? {
  guard let data = line.data(using: .utf8) else { return nil }
  return (try? JSONSerialization.jsonObject(with: data)) as? [String: Any]
}

private func toolEvent(name: String, input: Any?) -> AgentEvent? {
  toolSummary(name: name, input: input as? [String: Any] ?? [:]).map { .tool(summary: $0.summary, writes: $0.writes) }
}

/// `claude -p --output-format stream-json --verbose --include-partial-messages`, one line at a time.
/// Text comes from the streamed deltas; the complete text blocks in `assistant` messages repeat it and are skipped.
public struct ClaudeStreamParser {
  private var hasText = false
  private var blockStarted = false

  public init() {}

  public mutating func events(for line: String) -> [AgentEvent] {
    guard let e = jsonObject(line) else { return [] }
    switch e["type"] as? String {
    case "system":
      guard e["subtype"] as? String == "init", let id = e["session_id"] as? String else { return [] }
      let servers = e["mcp_servers"] as? [[String: Any]] ?? []
      let down = servers.contains {
        $0["name"] as? String == "trippack" && ["failed", "needs-auth"].contains($0["status"] as? String ?? "")
      }
      return down ? [.session(id), .failed(tripPackUnavailable)] : [.session(id)]
    case "stream_event":
      guard let event = e["event"] as? [String: Any] else { return [] }
      switch event["type"] as? String {
      case "content_block_start":
        blockStarted = true
        return []
      case "content_block_delta":
        guard let delta = event["delta"] as? [String: Any], delta["type"] as? String == "text_delta",
          let text = delta["text"] as? String, !text.isEmpty
        else { return [] }
        // Text before and after a tool call arrives as separate blocks; keep them apart like paragraphs.
        let separator = hasText && blockStarted ? "\n\n" : ""
        hasText = true
        blockStarted = false
        return [.text(separator + text)]
      default:
        return []
      }
    case "assistant":
      let content = (e["message"] as? [String: Any])?["content"] as? [[String: Any]] ?? []
      return content.compactMap { block in
        guard block["type"] as? String == "tool_use", let name = block["name"] as? String else { return nil }
        return toolEvent(name: name, input: block["input"])
      }
    case "result":
      if e["is_error"] as? Bool == false { return [.done] }
      let message = e["result"] as? String ?? ""
      return [.failed(message.isEmpty ? "agent 出错了" : message)]
    default:
      return []
    }
  }
}

/// `codex exec --json`, one line at a time.
public struct CodexStreamParser {
  /// The latest top-level `error` event. Codex keeps running after one (stream retries arrive this way), so it only
  /// becomes the failure message if the turn then fails or the process exits without finishing.
  public private(set) var lastError: String?
  private var messages = 0

  /// Codex's own resource probes, shown no more than Claude's ToolSearch.
  private static let plumbing: Set<String> = ["list_mcp_resources", "list_mcp_resource_templates", "read_mcp_resource"]

  public init() {}

  public mutating func events(for line: String) -> [AgentEvent] {
    guard let e = jsonObject(line) else { return [] }
    switch e["type"] as? String {
    case "thread.started":
      return (e["thread_id"] as? String).map { [.session($0)] } ?? []
    case "item.completed":
      return (e["item"] as? [String: Any]).map { completed($0) } ?? []
    case "turn.completed":
      return [.done]
    case "turn.failed":
      let message = (e["error"] as? [String: Any])?["message"] as? String
      return [.failed(message ?? lastError ?? "agent 出错了")]
    case "error":
      lastError = e["message"] as? String ?? lastError
      return []
    default:
      return []
    }
  }

  private mutating func completed(_ item: [String: Any]) -> [AgentEvent] {
    switch item["type"] as? String {
    case "agent_message":
      guard let text = item["text"] as? String, !text.isEmpty else { return [] }
      messages += 1
      return [.text(messages == 1 ? text : "\n\n" + text)]
    case "mcp_tool_call":
      let server = item["server"] as? String ?? ""
      let tool = item["tool"] as? String ?? ""
      let error = (item["error"] as? [String: Any])?["message"] as? String ?? ""
      if server == "trippack" && error.contains("MCP startup failed") { return [.failed(tripPackUnavailable)] }
      if Self.plumbing.contains(tool) { return [] }
      // ChatGPT apps all come from one server, "codex_apps", with the app in the tool name: "gmail.search_threads".
      let name: String
      if server == "codex_apps", let dot = tool.firstIndex(of: ".") {
        name = "mcp__\(tool[..<dot])__\(tool[tool.index(after: dot)...])"
      } else {
        name = "mcp__\(server)__\(tool)"
      }
      return toolEvent(name: name, input: item["arguments"]).map { [$0] } ?? []
    case "web_search":
      return toolEvent(name: "WebSearch", input: ["query": item["query"] as? String ?? ""]).map { [$0] } ?? []
    default:
      // "error" items are warnings; "tool_call" is Codex's code-mode wrapper around the real calls.
      return []
    }
  }
}
