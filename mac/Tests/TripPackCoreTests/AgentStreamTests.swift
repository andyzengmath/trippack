import Testing
import TripPackCore

private func run<P>(_ parser: inout P, _ sample: String, _ events: (inout P, String) -> [AgentEvent]) -> [AgentEvent] {
  sample.split(separator: "\n").flatMap { events(&parser, String($0)) }
}

private func texts(_ events: [AgentEvent]) -> String {
  events.compactMap { if case .text(let t) = $0 { return t } else { return nil } }.joined()
}

private func tools(_ events: [AgentEvent]) -> [AgentEvent] {
  events.filter { if case .tool = $0 { return true } else { return false } }
}

@Test func claudeSampleBecomesEvents() {
  var p = ClaudeStreamParser()
  let events = run(&p, claudeSample) { $0.events(for: $1) }
  #expect(events.first == .session("2d08d08f-7fbd-4037-80a1-22f51e0d916f"))
  #expect(tools(events) == [.tool(summary: "打开网页：trippack.example.workers.dev", writes: false)])
  #expect(texts(events) == "```json\n{\"ok\":true}\n```")  // deltas only; the whole-block copy is not repeated
  #expect(events.last == .done)
}

@Test func claudeSeparatesTextBlocksAndHidesToolSearch() {
  var p = ClaudeStreamParser()
  let events = run(&p, claudePartialSample) { $0.events(for: $1) }
  #expect(events.first == .session("e0936d39-647b-468f-b286-06f67788e2b2"))
  #expect(tools(events) == [.tool(summary: "查看行程列表", writes: false)])
  #expect(texts(events) == "我先加载 TripPack 的\n\nTripPack 里一")
  #expect(events.last == .done)
}

@Test func claudeErrorResultFails() {
  var p = ClaudeStreamParser()
  #expect(
    p.events(for: #"{"type":"result","subtype":"error_during_execution","is_error":true,"result":"额度用完了"}"#)
      == [.failed("额度用完了")])
  #expect(p.events(for: #"{"type":"result","subtype":"error_during_execution","is_error":true}"#) == [.failed("agent 出错了")])
  #expect(p.events(for: "不是 JSON") == [])
}

@Test func claudeFailsWhenTripPackDoesNotConnect() {
  // A wrong or revoked token: Claude still finishes the turn successfully; only init says the server failed.
  var p = ClaudeStreamParser()
  #expect(
    p.events(for: #"{"type":"system","subtype":"init","session_id":"s","mcp_servers":[{"name":"trippack","status":"failed"}]}"#)
      == [.session("s"), .failed(tripPackUnavailable)])
  #expect(
    p.events(for: #"{"type":"system","subtype":"init","session_id":"s","mcp_servers":[{"name":"trippack","status":"needs-auth"}]}"#)
      == [.session("s"), .failed(tripPackUnavailable)])
  #expect(
    p.events(for: #"{"type":"system","subtype":"init","session_id":"s","mcp_servers":[{"name":"trippack","status":"pending"}]}"#)
      == [.session("s")])
}

@Test func codexSampleBecomesEvents() {
  var p = CodexStreamParser()
  let events = run(&p, codexSample) { $0.events(for: $1) }
  #expect(
    events == [
      .session("01a287d0-be5b-7211-b346-efdd5adacdbe"),
      .text("正在用 TripPack 的 `list_trips` 统计行程。"),
      .tool(summary: "查看行程列表", writes: false),
      .text("\n\n3"),
      .done,
    ])
}

@Test func codexResumeSampleShowsBothMessages() {
  var p = CodexStreamParser()
  let events = run(&p, codexResumeSample) { $0.events(for: $1) }
  #expect(events.first == .session("01a287d0-be5b-7211-b346-efdd5adacdbe"))
  #expect(texts(events).hasPrefix("刚才查到 3 个行程。我会用 `apply_patch`"))
  #expect(texts(events).contains("\n\n刚才查到 3 个行程。\n\n`note.txt` 创建失败"))
  #expect(events.last == .done)
}

@Test func codexWarningIsNotAFailure() {
  var p = CodexStreamParser()
  #expect(
    p.events(for: #"{"type":"item.completed","item":{"id":"item_0","type":"error","message":"Under-development features enabled","severity":"warning"}}"#)
      == [])
  #expect(p.events(for: #"{"type":"thread.started","thread_id":"t-1"}"#) == [.session("t-1")])
  #expect(p.events(for: #"{"type":"item.completed","item":{"id":"item_1","type":"agent_message","text":"好的"}}"#) == [.text("好的")])
  #expect(p.events(for: #"{"type":"item.completed","item":{"id":"item_2","type":"agent_message","text":"第二段"}}"#) == [.text("\n\n第二段")])
  #expect(p.events(for: #"{"type":"turn.completed","usage":{}}"#) == [.done])
  #expect(p.events(for: #"{"type":"turn.failed","error":{"message":"连不上模型"}}"#) == [.failed("连不上模型")])
}

@Test func codexTopLevelErrorWaitsForTurnFailed() {
  // codex exec keeps running after a top-level error (stream retries arrive this way); turn.failed is what ends it.
  var p = CodexStreamParser()
  #expect(p.events(for: #"{"type":"error","message":"Reconnecting... 1/5"}"#) == [])
  #expect(p.lastError == "Reconnecting... 1/5")
  #expect(p.events(for: #"{"type":"turn.failed","error":{}}"#) == [.failed("Reconnecting... 1/5")])
  var q = CodexStreamParser()
  #expect(q.events(for: #"{"type":"turn.failed"}"#) == [.failed("agent 出错了")])
}

@Test func codexToolCallsFromOtherServers() {
  var p = CodexStreamParser()
  #expect(
    p.events(for: #"{"type":"item.completed","item":{"id":"i","type":"mcp_tool_call","server":"codex_apps","tool":"gmail.search_threads","arguments":{"query":"机票"},"result":null,"error":null,"status":"completed"}}"#)
      == [.tool(summary: "gmail：search_threads", writes: false)])
  #expect(
    p.events(for: #"{"type":"item.completed","item":{"id":"i","type":"web_search","query":"Denver 二月 天气"}}"#)
      == [.tool(summary: "上网搜索：Denver 二月 天气", writes: false)])
  #expect(p.events(for: #"{"type":"item.completed","item":{"id":"i","type":"tool_call","tool":"exec"}}"#) == [])
  #expect(
    p.events(for: #"{"type":"item.started","item":{"id":"i","type":"mcp_tool_call","server":"trippack","tool":"list_trips","arguments":{},"status":"in_progress"}}"#)
      == [])
}

@Test func codexFailsWhenTripPackDoesNotStart() {
  // Captured with a wrong token: Codex probes the server's resources, gets "Auth required", then answers normally.
  var p = CodexStreamParser()
  let line =
    #"{"type":"item.completed","item":{"id":"item_5","type":"mcp_tool_call","server":"trippack","tool":"list_mcp_resources","arguments":{"server":"trippack"},"result":null,"error":{"message":"resources/list failed: failed to get client: MCP startup failed: handshaking with MCP server failed: Send message error Transport [rmcp] error: Auth required, when send initialize request"},"status":"failed"}}"#
  #expect(p.events(for: line) == [.failed(tripPackUnavailable)])
  // Codex's own resource probes are plumbing, like Claude's ToolSearch.
  #expect(
    p.events(for: #"{"type":"item.completed","item":{"id":"i","type":"mcp_tool_call","server":"trippack","tool":"list_mcp_resource_templates","arguments":{},"result":{"resourceTemplates":[]},"error":null,"status":"completed"}}"#)
      == [])
}
