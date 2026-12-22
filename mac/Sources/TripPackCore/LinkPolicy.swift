import Foundation

/// Where a link the web page wants to open should go.
public enum LinkAction: Equatable, Sendable {
  /// Stays in the app window: TripPack's own pages, `about:` and `blob:` URLs.
  case inApp
  /// Goes to the default browser or the system handler: other web sites, mail, phone numbers.
  case external
  /// Not opened at all.
  case ignore
}

public func linkAction(for url: URL, appOrigin: URL) -> LinkAction {
  switch url.scheme?.lowercased() {
  case "about", "blob": .inApp
  case "http", "https": sameOrigin(url, appOrigin) ? .inApp : .external
  case "mailto", "tel": .external
  default: .ignore
  }
}

/// Whether a frame's security origin (as WKSecurityOrigin reports it: port 0 is the scheme's default) is the server's.
public func isAppOrigin(scheme: String, host: String, port: Int, appOrigin: URL) -> Bool {
  var components = URLComponents()
  components.scheme = scheme
  components.host = host
  components.port = port == 0 ? nil : port
  guard !host.isEmpty, let url = components.url else { return false }
  return sameOrigin(url, appOrigin)
}

private func sameOrigin(_ a: URL, _ b: URL) -> Bool {
  a.scheme?.lowercased() == b.scheme?.lowercased()
    && a.host()?.lowercased() == b.host()?.lowercased()
    && effectivePort(a) == effectivePort(b)
}

private func effectivePort(_ url: URL) -> Int? {
  if let port = url.port { return port }
  switch url.scheme?.lowercased() {
  case "https": return 443
  case "http": return 80
  default: return nil
  }
}
