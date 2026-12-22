import Foundation
import TripPackCore
import WebKit

/// The chat behind the panel, shared by the window's bridge and `--agent-probe`. Takes the page's messages
/// (AgentOut in src/web/lib/agentBridge.ts) and answers with AgentIn dictionaries.
@MainActor
final class AgentChat {
  private enum Ping {
    case ok
    case unauthorized
    case failed(String)
  }

  private let server: URL
  private let tokens: TokenStore
  /// The probe names its agent; the app remembers the panel's choice.
  private let fixedKind: AgentKind?
  private let post: ([String: Any]) -> Void
  private let runner = AgentRunner()
  private var sessionId: String?
  private var running = false
  /// Bumped by every send and stop, so late replies from an earlier turn are dropped.
  private var turn = 0

  init(server: URL, tokens: TokenStore, fixedKind: AgentKind? = nil, post: @escaping ([String: Any]) -> Void) {
    self.server = server
    self.tokens = tokens
    self.fixedKind = fixedKind
    self.post = post
    // Warm up, so the first status doesn't wait for the login shell.
    LoginEnvironment.shared.get { _ in }
  }

  private var mcpURL: URL { URL(string: "/mcp", relativeTo: server)!.absoluteURL }

  func handle(_ message: [String: Any]) {
    switch message["type"] as? String {
    case "status":
      postStatus()
    case "send":
      guard let prompt = message["prompt"] as? String, !prompt.isEmpty else { return }
      send(prompt, context: message["context"] as? [String: Any])
    case "stop":
      cancel()
      post(["type": "done"])
    case "reset":
      // Done lets the page refresh if the agent already changed something.
      if running { post(["type": "done"]) }
      cancel()
      sessionId = nil
    case "setAgent":
      guard let kind = (message["agent"] as? String).flatMap(AgentKind.init(rawValue:)) else { return }
      cancel()
      UserDefaults.standard.set(kind.rawValue, forKey: "AgentKind")
      sessionId = nil
      postStatus()
    case "setToken":
      guard let token = message["token"] as? String, !token.isEmpty else { return }
      tokens.save(token)
      postStatus()
    default:
      break
    }
  }

  /// Ends everything without telling the page: it's being replaced, or the app is quitting.
  func shutDown() {
    cancel()
    sessionId = nil
  }

  private func cancel() {
    turn += 1
    runner.stop()
    running = false
  }

  private func postStatus() {
    LoginEnvironment.shared.get { [weak self] environment in
      guard let self else { return }
      let found = self.installed(environment)
      self.post([
        "type": "status",
        "agents": AgentKind.allCases.map { ["kind": $0.rawValue, "label": $0.displayName, "found": found[$0] != nil] },
        "current": self.currentKind(found)?.rawValue ?? NSNull(),
        "hasToken": self.tokens.read() != nil,
        "running": self.running,
      ])
    }
  }

  private func installed(_ environment: [String: String]) -> [AgentKind: URL] {
    var found: [AgentKind: URL] = [:]
    for kind in AgentKind.allCases {
      found[kind] = locateAgent(
        kind, path: environment["PATH"] ?? "", home: FileManager.default.homeDirectoryForCurrentUser,
        isExecutable: FileManager.default.isExecutableFile(atPath:))
    }
    return found
  }

  /// The chosen agent (Claude Code unless the panel picked another) if it's installed, else whichever one is.
  private func currentKind(_ found: [AgentKind: URL]) -> AgentKind? {
    if let fixedKind { return found[fixedKind] != nil ? fixedKind : nil }
    let chosen = UserDefaults.standard.string(forKey: "AgentKind").flatMap(AgentKind.init(rawValue:)) ?? .claude
    return found[chosen] != nil ? chosen : AgentKind.allCases.first { found[$0] != nil }
  }

  private func send(_ prompt: String, context: [String: Any]?) {
    cancel()
    guard let token = tokens.read() else {
      post(["type": "needToken"])
      return
    }
    // The page sends its context only with the first message of a conversation.
    if context != nil { sessionId = nil }
    let turn = turn
    running = true
    // Both agents carry on without TripPack's tools when the key is bad, so check it before starting one.
    ping(token) { [weak self] outcome in
      guard let self, self.turn == turn else { return }
      switch outcome {
      case .ok: self.start(prompt, context: context, token: token, turn: turn)
      case .unauthorized: self.tokenRejected()
      case .failed(let message): self.fail(message)
      }
    }
  }

  private func start(_ prompt: String, context: [String: Any]?, token: String, turn: Int) {
    LoginEnvironment.shared.get { [weak self] environment in
      guard let self, self.turn == turn else { return }
      let found = self.installed(environment)
      guard let kind = self.currentKind(found), let executable = found[kind] else {
        self.fail("这台 Mac 上没找到 Claude Code 或 Codex")
        return
      }
      let instructions = agentInstructions()
      let page = agentContext(path: context?["path"] as? String, tripId: context?["tripId"] as? String)
      let invocation = agentInvocation(
        kind, sessionId: self.sessionId, mcpURL: self.mcpURL, token: token, instructions: instructions)
      let input = agentPrompt(
        kind, isNew: self.sessionId == nil, instructions: instructions, context: page, text: prompt)
      self.runner.start(kind, executable: executable, invocation: invocation, prompt: input, environment: environment) {
        [weak self] event in
        guard let self, self.turn == turn else { return }
        self.received(event, token: token, turn: turn)
      }
    }
  }

  private func received(_ event: AgentEvent, token: String, turn: Int) {
    switch event {
    case .session(let id):
      sessionId = id
    case .text(let text):
      post(["type": "text", "text": text])
    case .tool(let summary, let writes):
      post(["type": "tool", "summary": summary, "writes": writes])
    case .done:
      running = false
      post(["type": "done"])
    case .failed(let message):
      runner.stop()
      guard message == tripPackUnavailable else {
        fail(message)
        return
      }
      // Tell a key that stopped working apart from a server that can't be reached.
      ping(token) { [weak self] outcome in
        guard let self, self.turn == turn else { return }
        if case .unauthorized = outcome { self.tokenRejected() } else { self.fail(message) }
      }
    }
  }

  private func tokenRejected() {
    tokens.delete()
    running = false
    post(["type": "needToken"])
  }

  private func fail(_ message: String) {
    running = false
    post(["type": "error", "message": message])
  }

  private func ping(_ token: String, done: @escaping (Ping) -> Void) {
    var request = URLRequest(url: mcpURL, timeoutInterval: 15)
    request.httpMethod = "POST"
    request.setValue("application/json", forHTTPHeaderField: "Content-Type")
    request.setValue("application/json, text/event-stream", forHTTPHeaderField: "Accept")
    request.setValue("Bearer \(token)", forHTTPHeaderField: "Authorization")
    request.httpBody = Data(#"{"jsonrpc":"2.0","id":1,"method":"ping"}"#.utf8)
    URLSession.shared.dataTask(with: request) { _, response, error in
      let status = (response as? HTTPURLResponse)?.statusCode
      let outcome: Ping
      if let error {
        outcome = .failed("连不上 TripPack：\(error.localizedDescription)")
      } else if status == 401 {
        outcome = .unauthorized
      } else if let status, (200..<300).contains(status) {
        outcome = .ok
      } else {
        outcome = .failed("TripPack 服务器出错（\(status ?? 0)）")
      }
      DispatchQueue.main.async { MainActor.assumeIsolated { done(outcome) } }
    }.resume()
  }
}

/// The trip-prep skill: the file named by TRIPPACK_SKILL, else the copy build-app.sh puts in the app, else one line.
private func agentInstructions() -> String {
  let custom = ProcessInfo.processInfo.environment["TRIPPACK_SKILL"].map { URL(fileURLWithPath: $0) }
  let bundled = Bundle.main.url(forResource: "trip-prep", withExtension: "md")
  for url in [custom, bundled].compactMap({ $0 }) {
    if let text = try? String(contentsOf: url, encoding: .utf8) { return skillInstructions(text) }
  }
  return "你是 TripPack 的助手，用 trippack 的工具读写行程，用中文回答。"
}

/// Connects the page's chat panel (`window.webkit.messageHandlers.tripPackAgent`) to AgentChat, and sends its answers
/// back as `tp:agent` events.
@MainActor
final class AgentBridge: NSObject, WKScriptMessageHandler {
  static let name = "tripPackAgent"

  private let server: URL
  weak var webView: WKWebView?
  private var chat: AgentChat!

  init(server: URL, tokens: TokenStore) {
    self.server = server
    super.init()
    chat = AgentChat(server: server, tokens: tokens) { [weak self] in self?.post($0) }
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    // Only TripPack's own page may drive an agent that holds the user's key.
    let origin = message.frameInfo.securityOrigin
    guard message.frameInfo.isMainFrame,
      isAppOrigin(scheme: origin.protocol, host: origin.host, port: origin.port, appOrigin: server),
      let body = message.body as? [String: Any]
    else { return }
    chat.handle(body)
  }

  func toggle() { post(["type": "toggle"]) }

  func shutDown() { chat.shutDown() }

  private func post(_ message: [String: Any]) {
    guard let webView, let data = try? JSONSerialization.data(withJSONObject: message) else { return }
    let json = String(decoding: data, as: UTF8.self)
    webView.evaluateJavaScript(
      "window.dispatchEvent(new CustomEvent('tp:agent', { detail: \(json) }))", completionHandler: nil)
  }
}
