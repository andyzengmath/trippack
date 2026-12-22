import Foundation
import Testing
import TripPackCore

@Test func contextNamesThePageAndTrip() {
  #expect(agentContext(path: "/trips/t1", tripId: "t1") == "当前页面：/trips/t1；当前行程 ID：t1")
  #expect(agentContext(path: "/", tripId: nil) == "当前页面：/")
  #expect(agentContext(path: "/", tripId: "") == "当前页面：/")
  #expect(agentContext(path: nil, tripId: nil) == nil)
}

@Test func skillFrontMatterIsDropped() {
  let skill = "---\nname: trip-prep\ndescription: 准备行程\n---\n\n# 准备行程\n\n先读行程。\n"
  #expect(skillInstructions(skill) == "# 准备行程\n\n先读行程。")
  #expect(skillInstructions("  # 没有头\n") == "# 没有头")
  // An unclosed header is not front matter.
  #expect(skillInstructions("---\nname: x\n正文") == "---\nname: x\n正文")
}

@Test func loginEnvironmentIsReadAfterTheMarker() {
  var data = Data("Last login: today\u{1B}]0;title\u{07}".utf8)
  data.append(Data("\0TPENV\0PATH=/a:/b\0EMPTY=\0EQ=x=y\0junk\0".utf8))
  #expect(parseLoginEnvironment(data, marker: "TPENV") == ["PATH": "/a:/b", "EMPTY": "", "EQ": "x=y"])
  #expect(parseLoginEnvironment(Data("PATH=/a\0".utf8), marker: "TPENV") == nil)
}

@Test func linesSurviveChunksThatSplitACharacter() {
  let bytes = Array("你好\n世界\n\n末".utf8)
  var buffer = LineBuffer()
  // "你好\n" is 7 bytes; cut inside 世 (bytes 7–9).
  #expect(buffer.append(Data(bytes[0..<8])) == ["你好"])
  #expect(buffer.append(Data(bytes[8...])) == ["世界"])
  #expect(buffer.finish() == ["末"])
  #expect(buffer.finish() == [])
}

@Test func onlyTheServersOwnPagesReachTheAgent() {
  let local = URL(string: "http://127.0.0.1:5173")!
  let live = URL(string: "https://trippack.example.workers.dev")!
  #expect(isAppOrigin(scheme: "http", host: "127.0.0.1", port: 5173, appOrigin: local))
  // WebKit reports the scheme's default port as 0.
  #expect(isAppOrigin(scheme: "https", host: "trippack.example.workers.dev", port: 0, appOrigin: live))
  #expect(isAppOrigin(scheme: "https", host: "trippack.example.workers.dev", port: 443, appOrigin: live))
  #expect(!isAppOrigin(scheme: "http", host: "127.0.0.1", port: 5174, appOrigin: local))
  #expect(!isAppOrigin(scheme: "http", host: "trippack.example.workers.dev", port: 0, appOrigin: live))
  #expect(!isAppOrigin(scheme: "https", host: "evil.example", port: 0, appOrigin: live))
  // The error page (loadHTMLString without a base URL) has no host.
  #expect(!isAppOrigin(scheme: "about", host: "", port: 0, appOrigin: live))
}
