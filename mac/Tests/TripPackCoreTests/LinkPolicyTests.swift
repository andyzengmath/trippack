import Foundation
import Testing
import TripPackCore

private let app = URL(string: "https://trippack.example.workers.dev")!
private func action(_ s: String) -> LinkAction { linkAction(for: URL(string: s)!, appOrigin: app) }

@Test func sameOriginStaysInApp() {
  #expect(action("https://trippack.example.workers.dev/trips/abc?x=1") == .inApp)
  #expect(action("about:blank") == .inApp)
  #expect(action("blob:https://trippack.example.workers.dev/5c1d") == .inApp)
}

@Test func otherPlacesOpenOutsideTheApp() {
  for s in [
    "https://www.marriott.com/reservation", "http://trippack.example.workers.dev/",
    "https://trippack.example.workers.dev:8443/", "mailto:a@b.com", "tel:+12155550100",
  ] {
    #expect(action(s) == .external)
  }
}

@Test func otherSchemesAreIgnored() {
  for s in ["file:///etc/hosts", "trippack://x", "javascript:void(0)"] { #expect(action(s) == .ignore) }
}
