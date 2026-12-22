import AppKit
import TripPackCore

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate {
  private var windowController: MainWindowController?
  private var probe: AgentProbe?

  func applicationDidFinishLaunching(_ notification: Notification) {
    let arguments = CommandLine.arguments
    if let flag = arguments.firstIndex(of: "--agent-probe") {
      let probe = AgentProbe()
      self.probe = probe
      probe.start(arguments: Array(arguments[(flag + 1)...]))
      return
    }
    let smoke = CommandLine.arguments.contains("--smoke")
    let server = resolveServerURL(
      environment: ProcessInfo.processInfo.environment["TRIPPACK_URL"],
      defaults: UserDefaults.standard.string(forKey: "ServerURL"),
      bundled: Bundle.main.object(forInfoDictionaryKey: bundledServerURLKey) as? String)
    let controller = MainWindowController(server: server, smoke: smoke)
    windowController = controller
    NSApp.mainMenu = MainMenu.build(target: controller)
    controller.showWindow(nil)
    // A smoke run shouldn't take focus away from whatever the user is doing.
    if !smoke { NSApp.activate() }
  }

  func applicationWillTerminate(_ notification: Notification) {
    windowController?.stopAssistant()
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }
}
