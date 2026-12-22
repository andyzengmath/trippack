import Foundation

/// The line that tells the agent where the user is: 「当前页面：/trips/x；当前行程 ID：x」.
public func agentContext(path: String?, tripId: String?) -> String? {
  guard let path, !path.isEmpty else { return nil }
  guard let tripId, !tripId.isEmpty else { return "当前页面：\(path)" }
  return "当前页面：\(path)；当前行程 ID：\(tripId)"
}

/// A skill file's body, without the `---` header that only skill loaders read.
public func skillInstructions(_ markdown: String) -> String {
  var text = markdown
  if text.hasPrefix("---\n"), let end = text.range(of: "\n---\n", range: text.index(text.startIndex, offsetBy: 3)..<text.endIndex) {
    text = String(text[end.upperBound...])
  }
  return text.trimmingCharacters(in: .whitespacesAndNewlines)
}

/// `env -0` output that follows `\0<marker>\0`; whatever an interactive shell printed before the marker is skipped.
/// Nil when the marker is missing.
public func parseLoginEnvironment(_ data: Data, marker: String) -> [String: String]? {
  guard let start = data.range(of: Data("\0\(marker)\0".utf8)) else { return nil }
  var environment: [String: String] = [:]
  for entry in data[start.upperBound...].split(separator: 0) {
    guard let pair = String(data: Data(entry), encoding: .utf8), let eq = pair.firstIndex(of: "=") else { continue }
    environment[String(pair[..<eq])] = String(pair[pair.index(after: eq)...])
  }
  return environment
}

/// Splits a byte stream into lines. Bytes are only decoded once a line is complete, so a character cut in two by
/// the pipe still comes out whole. Empty lines are dropped.
public struct LineBuffer {
  private var pending = Data()

  public init() {}

  public mutating func append(_ data: Data) -> [String] {
    pending.append(data)
    guard let last = pending.lastIndex(of: UInt8(ascii: "\n")) else { return [] }
    let complete = pending[..<last]
    pending = Data(pending[pending.index(after: last)...])
    return Self.lines(complete)
  }

  /// The last line when the stream ended without a newline.
  public mutating func finish() -> [String] {
    defer { pending = Data() }
    return Self.lines(pending)
  }

  private static func lines(_ data: Data) -> [String] {
    data.split(separator: UInt8(ascii: "\n")).compactMap { String(data: Data($0), encoding: .utf8) }
  }
}
