import Foundation
import Testing
import TripPackCore

@Test func environmentWinsThenDefaults() {
  #expect(
    resolveServerURL(environment: "http://127.0.0.1:5173", defaults: "https://example.com", bundled: nil).absoluteString
      == "http://127.0.0.1:5173")
  #expect(
    resolveServerURL(environment: nil, defaults: "https://example.com/some/path?q=1", bundled: nil).absoluteString
      == "https://example.com")
  #expect(resolveServerURL(environment: nil, defaults: nil, bundled: nil) == defaultServerURL)
}

@Test func bundledServerIsUsedWhenNothingElseIsSet() {
  let bundled = "https://trippack.example.workers.dev"
  #expect(resolveServerURL(environment: nil, defaults: nil, bundled: bundled).absoluteString == bundled)
  #expect(
    resolveServerURL(environment: nil, defaults: "https://example.com", bundled: bundled).absoluteString
      == "https://example.com")
  #expect(resolveServerURL(environment: nil, defaults: nil, bundled: "http://example.com") == defaultServerURL)
}

@Test func unsafeOrBrokenValuesAreSkipped() {
  #expect(resolveServerURL(environment: "http://example.com", defaults: nil, bundled: nil) == defaultServerURL)
  #expect(
    resolveServerURL(environment: "ftp://example.com", defaults: "https://ok.example.com", bundled: nil).absoluteString
      == "https://ok.example.com")
  #expect(resolveServerURL(environment: "不是网址", defaults: "", bundled: nil) == defaultServerURL)
}
