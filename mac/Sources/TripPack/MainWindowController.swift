import AppKit
import TripPackCore
import UniformTypeIdentifiers
import WebKit

/// The one window: TripPack's web app in a WKWebView, with links, downloads, uploads and load errors handled
/// the Mac way.
@MainActor
final class MainWindowController: NSWindowController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate,
  NSMenuItemValidation, NSToolbarDelegate
{
  /// The web app's default-theme background (tokens.ts), so the window never flashes white while loading.
  private static let background = NSColor(name: nil) { appearance in
    appearance.bestMatch(from: [.darkAqua, .aqua]) == .darkAqua
      ? NSColor(srgbRed: 0x0A / 255, green: 0x14 / 255, blue: 0x13 / 255, alpha: 1)
      : NSColor(srgbRed: 0xF4 / 255, green: 0xF6 / 255, blue: 0xF6 / 255, alpha: 1)
  }

  private let server: URL
  private let webView: WKWebView
  private let smokeTest: SmokeTest?
  private let assistant: AgentBridge
  /// While the error page is showing: the address that failed, for Retry and ⌘R.
  private var failedURL: URL?
  private var destinations: [ObjectIdentifier: URL] = [:]

  init(server: URL, smoke: Bool) {
    self.server = server
    let config = WKWebViewConfiguration()
    // A smoke run never touches the real cookies.
    config.websiteDataStore = smoke ? .nonPersistent() : .default()
    config.applicationNameForUserAgent = userAgentApplicationName(version: "1.0")
    // A smoke run never touches the keychain either.
    assistant = AgentBridge(server: server, tokens: smoke ? MemoryTokenStore() : KeychainTokenStore(server: server))
    config.userContentController.add(assistant, name: AgentBridge.name)
    webView = WKWebView(frame: NSRect(x: 0, y: 0, width: 1200, height: 800), configuration: config)
    webView.allowsBackForwardNavigationGestures = true
    webView.underPageBackgroundColor = Self.background
    webView.isHidden = true
    assistant.webView = webView
    smokeTest = smoke ? SmokeTest(webView: webView) : nil

    let window = NSWindow(
      contentRect: NSRect(x: 0, y: 0, width: 1200, height: 800),
      styleMask: [.titled, .closable, .miniaturizable, .resizable], backing: .buffered, defer: false)
    window.title = "TripPack"
    window.contentMinSize = NSSize(width: 900, height: 600)
    window.tabbingMode = .disallowed
    window.backgroundColor = Self.background
    window.contentView = webView
    window.center()
    if !smoke {
      _ = window.setFrameUsingName("TripPackMain")
      _ = window.setFrameAutosaveName("TripPackMain")
    }
    super.init(window: window)

    let toolbar = NSToolbar(identifier: "TripPackMain")
    toolbar.delegate = self
    toolbar.displayMode = .iconOnly
    window.toolbar = toolbar
    window.toolbarStyle = .unified
    webView.navigationDelegate = self
    webView.uiDelegate = self
    smokeTest?.start()
    webView.load(URLRequest(url: server))
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  // MARK: Menu commands

  @objc func newTrip(_ sender: Any?) { open(path: "/trips/new") }
  @objc func showTrips(_ sender: Any?) { open(path: "/") }
  @objc func showModules(_ sender: Any?) { open(path: "/modules") }
  @objc func showSettings(_ sender: Any?) { open(path: "/settings") }
  @objc func goBack(_ sender: Any?) { webView.goBack() }
  @objc func goForward(_ sender: Any?) { webView.goForward() }
  @objc func toggleAssistant(_ sender: Any?) { assistant.toggle() }

  func stopAssistant() { assistant.shutDown() }

  @objc func reloadPage(_ sender: Any?) {
    if let failedURL {
      webView.load(URLRequest(url: failedURL))
    } else {
      webView.reload()
    }
  }

  func validateMenuItem(_ menuItem: NSMenuItem) -> Bool {
    switch menuItem.action {
    case #selector(goBack(_:)): webView.canGoBack
    case #selector(goForward(_:)): webView.canGoForward
    default: true
    }
  }

  private func open(path: String) {
    webView.load(URLRequest(url: URL(string: path, relativeTo: server)!.absoluteURL))
  }

  // MARK: Toolbar

  private static let assistantItem = NSToolbarItem.Identifier("assistant")

  func toolbarDefaultItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    [.flexibleSpace, Self.assistantItem]
  }

  func toolbarAllowedItemIdentifiers(_ toolbar: NSToolbar) -> [NSToolbarItem.Identifier] {
    [.flexibleSpace, Self.assistantItem]
  }

  func toolbar(
    _ toolbar: NSToolbar, itemForItemIdentifier itemIdentifier: NSToolbarItem.Identifier,
    willBeInsertedIntoToolbar flag: Bool
  ) -> NSToolbarItem? {
    guard itemIdentifier == Self.assistantItem else { return nil }
    let item = NSToolbarItem(itemIdentifier: itemIdentifier)
    item.label = "助手"
    item.toolTip = "助手（⌘J）"
    item.image = NSImage(systemSymbolName: "bubble.left.and.text.bubble.right", accessibilityDescription: "助手")
    item.isBordered = true
    item.target = self
    item.action = #selector(toggleAssistant(_:))
    return item
  }

  // MARK: Navigation

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
    decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
  ) {
    if navigationAction.shouldPerformDownload {
      decisionHandler(.download)
      return
    }
    guard let url = navigationAction.request.url else {
      decisionHandler(.cancel)
      return
    }
    let action = linkAction(for: url, appOrigin: server)
    // Frames inside a page never send anything to the browser; only the page itself does.
    if navigationAction.targetFrame?.isMainFrame == false {
      decisionHandler(action == .inApp ? .allow : .cancel)
      return
    }
    switch action {
    case .inApp:
      decisionHandler(.allow)
    case .external:
      NSWorkspace.shared.open(url)
      decisionHandler(.cancel)
    case .ignore:
      decisionHandler(.cancel)
    }
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
    decisionHandler: @escaping @MainActor (WKNavigationResponsePolicy) -> Void
  ) {
    let disposition = (navigationResponse.response as? HTTPURLResponse)?.value(forHTTPHeaderField: "Content-Disposition")
    let attachment = disposition?.lowercased().hasPrefix("attachment") ?? false
    decisionHandler(attachment || !navigationResponse.canShowMIMEType ? .download : .allow)
  }

  /// `target=_blank` and "open in new window": no second window; TripPack pages open here, the rest outside.
  func webView(
    _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
    for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
  ) -> WKWebView? {
    guard let url = navigationAction.request.url else { return nil }
    switch linkAction(for: url, appOrigin: server) {
    case .inApp: webView.load(navigationAction.request)
    case .external: NSWorkspace.shared.open(url)
    case .ignore: break
    }
    return nil
  }

  /// A full page load brings a new panel; a turn from the old page would have nowhere to show.
  func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
    assistant.shutDown()
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    if webView.isHidden {
      webView.isHidden = false
      window?.makeFirstResponder(webView)
    }
    // The error page is the only about: page the app shows.
    if webView.url?.scheme != "about" { failedURL = nil }
  }

  func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
    showErrorPage(for: error)
  }

  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
    showErrorPage(for: error)
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
    webView.reload()
  }

  private func showErrorPage(for error: Error) {
    let error = error as NSError
    // Cancelled loads and loads that became downloads (WebKit 102, "Frame load interrupted") aren't failures.
    if error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled { return }
    if error.domain == "WebKitErrorDomain" && error.code == 102 { return }
    let failed = (error.userInfo[NSURLErrorFailingURLErrorKey] as? URL) ?? webView.url ?? server
    failedURL = failed
    webView.loadHTMLString(errorPageHTML(message: error.localizedDescription, retryURL: failed), baseURL: nil)
  }

  // MARK: Downloads (backup export)

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
    download.delegate = self
  }

  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
    download.delegate = self
  }

  func download(
    _ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String,
    completionHandler: @escaping @MainActor (URL?) -> Void
  ) {
    let folder = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask)[0]
    let destination = downloadDestination(
      suggestedFilename: suggestedFilename, in: folder,
      fileExists: { FileManager.default.fileExists(atPath: $0.path) })
    destinations[ObjectIdentifier(download)] = destination
    completionHandler(destination)
  }

  func downloadDidFinish(_ download: WKDownload) {
    guard let destination = destinations.removeValue(forKey: ObjectIdentifier(download)) else { return }
    NSWorkspace.shared.activateFileViewerSelecting([destination])
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    destinations.removeValue(forKey: ObjectIdentifier(download))
    let alert = NSAlert()
    alert.messageText = "导出没成功：\(error.localizedDescription)"
    if let window {
      alert.beginSheetModal(for: window)
    } else {
      alert.runModal()
    }
  }

  // MARK: Uploads (backup import)

  func webView(
    _ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
    completionHandler: @escaping @MainActor ([URL]?) -> Void
  ) {
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.json]
    panel.allowsMultipleSelection = false
    panel.canChooseDirectories = false
    panel.canChooseFiles = true
    guard let window else {
      completionHandler(panel.runModal() == .OK ? panel.urls : nil)
      return
    }
    panel.beginSheetModal(for: window) { response in
      completionHandler(response == .OK ? panel.urls : nil)
    }
  }
}
