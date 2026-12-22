import Foundation
import TripPackCore

/// Runs one agent turn at a time: starts the CLI, writes the prompt to stdin, and turns its JSON stream into
/// AgentEvents on the main thread.
@MainActor
final class AgentRunner {
  private final class Turn {
    let process: Process
    var parser: Parser
    var lines = LineBuffer()
    var stderrTail = Data()
    var outputClosed = false
    var errorClosed = false
    var exited = false
    /// A done or failed went out; anything after it is ignored.
    var ended = false
    let onEvent: (AgentEvent) -> Void

    init(process: Process, parser: Parser, onEvent: @escaping (AgentEvent) -> Void) {
      self.process = process
      self.parser = parser
      self.onEvent = onEvent
    }
  }

  private enum Parser {
    case claude(ClaudeStreamParser)
    case codex(CodexStreamParser)

    mutating func events(for line: String) -> [AgentEvent] {
      switch self {
      case .claude(var p):
        let events = p.events(for: line)
        self = .claude(p)
        return events
      case .codex(var p):
        let events = p.events(for: line)
        self = .codex(p)
        return events
      }
    }

    var lastError: String? {
      if case .codex(let p) = self { return p.lastError }
      return nil
    }
  }

  private var turn: Turn?

  init() {
    // Writing the prompt to an agent that already quit must fail the write, not kill the app.
    signal(SIGPIPE, SIG_IGN)
  }

  func start(
    _ kind: AgentKind, executable: URL, invocation: AgentInvocation, prompt: String, environment: [String: String],
    onEvent: @escaping (AgentEvent) -> Void
  ) {
    stop()
    let folder = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
      .appending(path: "TripPack/agent")
    try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)

    let process = Process()
    process.executableURL = executable
    process.arguments = invocation.arguments
    process.currentDirectoryURL = folder
    process.environment = environment.merging(invocation.environment) { _, new in new }
    let input = Pipe()
    let output = Pipe()
    let errors = Pipe()
    process.standardInput = input
    process.standardOutput = output
    process.standardError = errors

    let turn = Turn(process: process, parser: kind == .claude ? .claude(.init()) : .codex(.init()), onEvent: onEvent)
    self.turn = turn
    output.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil }
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.received(output: data, for: turn) } }
    }
    errors.fileHandleForReading.readabilityHandler = { [weak self] handle in
      let data = handle.availableData
      if data.isEmpty { handle.readabilityHandler = nil }
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.received(errors: data, for: turn) } }
    }
    process.terminationHandler = { [weak self] _ in
      DispatchQueue.main.async { MainActor.assumeIsolated { self?.exited(turn) } }
    }

    do {
      try process.run()
    } catch {
      self.turn = nil
      onEvent(.failed("没能启动 \(kind.displayName)：\(error.localizedDescription)"))
      return
    }
    let stdin = input.fileHandleForWriting
    let data = Data(prompt.utf8)
    DispatchQueue.global(qos: .userInitiated).async {
      try? stdin.write(contentsOf: data)
      try? stdin.close()
    }
  }

  /// Ends the current turn; nothing more is reported from it.
  func stop() {
    guard let turn else { return }
    self.turn = nil
    if turn.process.isRunning { turn.process.terminate() }
  }

  private func received(output data: Data, for turn: Turn) {
    guard self.turn === turn else { return }
    if data.isEmpty {
      turn.outputClosed = true
      handle(turn.lines.finish(), for: turn)
      finishIfDone(turn)
    } else {
      handle(turn.lines.append(data), for: turn)
    }
  }

  private func received(errors data: Data, for turn: Turn) {
    guard self.turn === turn else { return }
    if data.isEmpty {
      turn.errorClosed = true
      finishIfDone(turn)
    } else {
      turn.stderrTail.append(data)
      if turn.stderrTail.count > 2048 { turn.stderrTail = Data(turn.stderrTail.suffix(2048)) }
    }
  }

  private func exited(_ turn: Turn) {
    guard self.turn === turn else { return }
    turn.exited = true
    finishIfDone(turn)
    // A hook's background child can keep the pipes open; don't wait for it forever.
    DispatchQueue.main.asyncAfter(deadline: .now() + 2) { [weak self] in
      MainActor.assumeIsolated { self?.finish(turn) }
    }
  }

  private func handle(_ lines: [String], for turn: Turn) {
    for line in lines {
      for event in turn.parser.events(for: line) {
        guard !turn.ended, self.turn === turn else { return }
        if case .done = event { turn.ended = true }
        if case .failed = event { turn.ended = true }
        turn.onEvent(event)
      }
    }
  }

  private func finishIfDone(_ turn: Turn) {
    if turn.exited && turn.outputClosed && turn.errorClosed { finish(turn) }
  }

  /// The process is gone. If the stream never said done or failed, say why it stopped.
  private func finish(_ turn: Turn) {
    guard self.turn === turn else { return }
    self.turn = nil
    guard !turn.ended else { return }
    turn.ended = true
    let lastLine = String(decoding: turn.stderrTail, as: UTF8.self)
      .split(whereSeparator: \.isNewline).last.map { $0.trimmingCharacters(in: .whitespaces) }
    let reason = lastLine.flatMap { $0.isEmpty ? nil : $0 } ?? "退出码 \(turn.process.terminationStatus)"
    turn.onEvent(.failed(turn.parser.lastError ?? "agent 意外退出：\(reason)"))
  }
}

/// The environment the user's terminal has (their interactive login shell), so an agent started from a Finder-opened app
/// finds node, his PATH and his settings. Read once in the background; about 0.7 s.
@MainActor
final class LoginEnvironment {
  static let shared = LoginEnvironment()

  private var value: [String: String]?
  private var waiting: [([String: String]) -> Void] = []

  func get(_ done: @escaping ([String: String]) -> Void) {
    if let value {
      done(value)
      return
    }
    waiting.append(done)
    guard waiting.count == 1 else { return }
    DispatchQueue.global(qos: .userInitiated).async {
      let environment = Self.read()
      DispatchQueue.main.async {
        MainActor.assumeIsolated {
          self.value = environment
          let callbacks = self.waiting
          self.waiting = []
          callbacks.forEach { $0(environment) }
        }
      }
    }
  }

  private nonisolated static func read() -> [String: String] {
    let base = ProcessInfo.processInfo.environment
    let shell = base["SHELL"].flatMap { ["zsh", "bash"].contains(URL(fileURLWithPath: $0).lastPathComponent) ? $0 : nil }
      ?? "/bin/zsh"
    // Interactive first: that's where nvm and most PATH additions live. A plain login shell if that hangs or fails.
    for flags in ["-lic", "-lc"] {
      if let login = run(shell, flags, environment: base) { return base.merging(login) { _, login in login } }
    }
    return base
  }

  private final class Box: @unchecked Sendable { var data = Data() }

  private nonisolated static func run(_ shell: String, _ flags: String, environment: [String: String]) -> [String: String]? {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: shell)
    process.arguments = [flags, #"printf '\0TPENV\0'; /usr/bin/env -0"#]
    process.environment = environment
    let output = Pipe()
    process.standardOutput = output
    process.standardError = FileHandle.nullDevice
    process.standardInput = FileHandle.nullDevice
    guard (try? process.run()) != nil else { return nil }
    let box = Box()
    let read = DispatchSemaphore(value: 0)
    DispatchQueue.global().async {
      box.data = output.fileHandleForReading.readDataToEndOfFile()
      read.signal()
    }
    guard read.wait(timeout: .now() + 5) == .success else {
      process.terminate()
      return nil
    }
    process.waitUntilExit()
    return parseLoginEnvironment(box.data, marker: "TPENV")
  }
}
