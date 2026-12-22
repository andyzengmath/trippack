import Foundation
import TripPackCore

/// `--agent-probe <claude|codex> <prompt>`: one chat turn without a window, against TRIPPACK_URL with the key in
/// TRIPPACK_TOKEN. Prints each message the panel would get as a JSON line (`event` instead of `type`) and exits 0
/// after done, 1 after an error or a rejected key, 64 on bad arguments.
@MainActor
final class AgentProbe {
  private var chat: AgentChat?

  func start(arguments: [String]) {
    guard arguments.count == 2, let kind = AgentKind(rawValue: arguments[0]), !arguments[1].isEmpty else {
      FileHandle.standardError.write(Data("用法：TripPack --agent-probe <claude|codex> <消息>\n".utf8))
      exit(64)
    }
    let environment = ProcessInfo.processInfo.environment
    let server = resolveServerURL(
      environment: environment["TRIPPACK_URL"], defaults: nil,
      bundled: Bundle.main.object(forInfoDictionaryKey: bundledServerURLKey) as? String)
    let chat = AgentChat(server: server, tokens: MemoryTokenStore(environment["TRIPPACK_TOKEN"]), fixedKind: kind) {
      [weak self] message in
      self?.print(message)
    }
    self.chat = chat
    chat.handle(["type": "send", "prompt": arguments[1], "context": ["path": "/"]])
  }

  private func print(_ message: [String: Any]) {
    var line = message
    line["event"] = line.removeValue(forKey: "type")
    if let data = try? JSONSerialization.data(withJSONObject: line, options: [.sortedKeys, .withoutEscapingSlashes]) {
      FileHandle.standardOutput.write(data + Data("\n".utf8))
    }
    switch message["type"] as? String {
    case "done":
      chat?.shutDown()
      exit(0)
    case "error", "needToken":
      chat?.shutDown()
      exit(1)
    default:
      break
    }
  }
}
