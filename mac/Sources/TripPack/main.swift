import AppKit

MainActor.assumeIsolated {
  let app = NSApplication.shared
  let delegate = AppDelegate()
  app.delegate = delegate
  // The agent probe runs without a window or a Dock icon.
  app.setActivationPolicy(CommandLine.arguments.contains("--agent-probe") ? .prohibited : .regular)
  app.run()
}
