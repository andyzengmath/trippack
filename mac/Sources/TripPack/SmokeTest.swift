import Foundation
import WebKit

/// `--smoke`: polls the page every 250 ms until the app is ready (`[data-ready]`), then asks the chat bridge for its
/// status the way the panel does. Prints one JSON line (the page state plus `agentStatus`) and quits with 0, 3 if the
/// bridge didn't answer, 2 on the error page, or 1 after 20 seconds.
@MainActor
final class SmokeTest {
  private static let probe = """
    JSON.stringify({ ready: !!document.querySelector('[data-ready]'),
      errorPage: document.body?.hasAttribute('data-error-page') ?? false,
      path: location.pathname, text: (document.body?.innerText ?? '').slice(0, 300), ua: navigator.userAgent })
    """
  private static let agentProbe = """
    return await new Promise((resolve) => {
      const timer = setTimeout(() => resolve(null), 8000);
      window.addEventListener('tp:agent', (e) => {
        if (e.detail?.type !== 'status') return;
        clearTimeout(timer);
        resolve(JSON.stringify(e.detail));
      });
      window.webkit.messageHandlers.tripPackAgent.postMessage({ type: 'status' });
    });
    """

  private let webView: WKWebView
  private let deadline = Date().addingTimeInterval(20)
  private var last = "{}"
  private var timer: Timer?
  private var checkingAgent = false
  /// Keeps App Nap from slowing the run down while the window sits behind other apps.
  private var activity: NSObjectProtocol?

  init(webView: WKWebView) {
    self.webView = webView
  }

  func start() {
    activity = ProcessInfo.processInfo.beginActivity(options: .userInitiated, reason: "TripPack smoke test")
    timer = Timer.scheduledTimer(withTimeInterval: 0.25, repeats: true) { [weak self] _ in
      MainActor.assumeIsolated { self?.tick() }
    }
  }

  private func tick() {
    if Date() >= deadline { finish(code: 1) }
    guard !checkingAgent else { return }
    webView.evaluateJavaScript(Self.probe) { [weak self] result, _ in
      guard let self, let json = result as? String else { return }
      self.last = json
      let state = (try? JSONSerialization.jsonObject(with: Data(json.utf8))) as? [String: Any] ?? [:]
      if state["ready"] as? Bool == true {
        self.checkAgent()
      } else if state["errorPage"] as? Bool == true {
        self.finish(code: 2)
      }
    }
  }

  private func checkAgent() {
    guard !checkingAgent else { return }
    checkingAgent = true
    webView.callAsyncJavaScript(Self.agentProbe, arguments: [:], in: nil, in: .page) { [weak self] result in
      guard let self else { return }
      let status = (try? result.get()) as? String
      var output = (try? JSONSerialization.jsonObject(with: Data(self.last.utf8))) as? [String: Any] ?? [:]
      output["agentStatus"] = status.flatMap { try? JSONSerialization.jsonObject(with: Data($0.utf8)) } ?? NSNull()
      if let data = try? JSONSerialization.data(withJSONObject: output, options: [.sortedKeys]) {
        self.last = String(decoding: data, as: UTF8.self)
      }
      self.finish(code: status == nil ? 3 : 0)
    }
  }

  private func finish(code: Int32) {
    timer?.invalidate()
    print(last)
    fflush(stdout)
    exit(code)
  }
}
