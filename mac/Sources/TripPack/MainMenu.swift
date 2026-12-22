import AppKit

/// The menu bar. App and window commands go to their usual targets; Edit commands go down the responder chain
/// to the web view so text fields in the page get undo, cut, copy, paste and select all.
@MainActor
enum MainMenu {
  static func build(target: MainWindowController) -> NSMenu {
    let bar = NSMenu()
    bar.addItem(
      submenu("TripPack", [
        item("关于 TripPack", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", target: NSApp),
        .separator(),
        item("隐藏 TripPack", #selector(NSApplication.hide(_:)), "h", target: NSApp),
        item("隐藏其他", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option], target: NSApp),
        .separator(),
        item("退出 TripPack", #selector(NSApplication.terminate(_:)), "q", target: NSApp),
      ]))
    bar.addItem(
      submenu("文件", [
        item("新建行程", #selector(MainWindowController.newTrip(_:)), "n", target: target),
        item("关闭窗口", #selector(NSWindow.performClose(_:)), "w"),
      ]))
    bar.addItem(
      submenu("编辑", [
        item("撤销", Selector(("undo:")), "z"),
        item("重做", Selector(("redo:")), "z", [.command, .shift]),
        .separator(),
        item("剪切", #selector(NSText.cut(_:)), "x"),
        item("拷贝", #selector(NSText.copy(_:)), "c"),
        item("粘贴", #selector(NSText.paste(_:)), "v"),
        item("全选", #selector(NSText.selectAll(_:)), "a"),
      ]))
    bar.addItem(
      submenu("显示", [
        item("重新载入", #selector(MainWindowController.reloadPage(_:)), "r", target: target),
        item("助手", #selector(MainWindowController.toggleAssistant(_:)), "j", target: target),
      ]))
    bar.addItem(
      submenu("前往", [
        item("行程", #selector(MainWindowController.showTrips(_:)), "1", target: target),
        item("模块", #selector(MainWindowController.showModules(_:)), "2", target: target),
        item("设置", #selector(MainWindowController.showSettings(_:)), ",", target: target),
        .separator(),
        item("后退", #selector(MainWindowController.goBack(_:)), "[", target: target),
        item("前进", #selector(MainWindowController.goForward(_:)), "]", target: target),
      ]))
    let window = submenu("窗口", [
      item("最小化", #selector(NSWindow.performMiniaturize(_:)), "m"),
      item("缩放", #selector(NSWindow.performZoom(_:)), ""),
    ])
    bar.addItem(window)
    NSApp.windowsMenu = window.submenu
    return bar
  }

  private static func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
    let menu = NSMenu(title: title)
    items.forEach(menu.addItem)
    let holder = NSMenuItem(title: title, action: nil, keyEquivalent: "")
    holder.submenu = menu
    return holder
  }

  private static func item(
    _ title: String, _ action: Selector, _ key: String, _ modifiers: NSEvent.ModifierFlags = .command,
    target: AnyObject? = nil
  ) -> NSMenuItem {
    let item = NSMenuItem(title: title, action: action, keyEquivalent: key)
    item.keyEquivalentModifierMask = modifiers
    item.target = target
    return item
  }
}
