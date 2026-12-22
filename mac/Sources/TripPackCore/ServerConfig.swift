import Foundation

/// The local dev server, shown when nothing names another one.
public let defaultServerURL = URL(string: "http://localhost:5173")!

/// Info.plist key with the server the app was built for; scripts/build-app.sh fills it in.
public let bundledServerURLKey = "TripPackServerURL"

/// The first acceptable server among the environment value (`TRIPPACK_URL`), the user default (`ServerURL`), the one
/// the app was built for (`bundledServerURLKey`) and `defaultServerURL`, as an origin
/// (scheme, host, port). Acceptable: https with a host, or http to this Mac (localhost, 127.0.0.1) for development.
public func resolveServerURL(environment: String?, defaults: String?, bundled: String?) -> URL {
  for raw in [environment, defaults, bundled].compactMap({ $0 }) {
    if let origin = acceptableOrigin(raw) { return origin }
  }
  return defaultServerURL
}

private func acceptableOrigin(_ raw: String) -> URL? {
  guard let url = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)),
    let scheme = url.scheme?.lowercased(),
    let host = url.host(), !host.isEmpty
  else { return nil }
  let thisMac = host == "localhost" || host == "127.0.0.1"
  guard scheme == "https" || (scheme == "http" && thisMac) else { return nil }
  var origin = URLComponents()
  origin.scheme = scheme
  origin.host = host
  origin.port = url.port
  return origin.url
}

/// The name WKWebView appends to its user agent; the web app looks for `TripPackMac/` (src/web/lib/platform.ts).
public func userAgentApplicationName(version: String) -> String {
  "TripPackMac/\(version)"
}
