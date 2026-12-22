import Foundation
import Security

/// Where the Mac app keeps its TripPack API key for the agent.
@MainActor
protocol TokenStore: AnyObject {
  func read() -> String?
  func save(_ token: String)
  func delete()
}

/// Smoke runs and the probe: nothing touches the keychain.
@MainActor
final class MemoryTokenStore: TokenStore {
  private var token: String?
  init(_ token: String? = nil) { self.token = token }
  func read() -> String? { token }
  func save(_ token: String) { self.token = token }
  func delete() { token = nil }
}

/// The login keychain, one item per server. The file-based keychain, because the data-protection one needs an
/// entitlement an ad-hoc signed app can't have. An ad-hoc rebuild changes the app's signature, so the first read after
/// reinstalling can ask for the login password once.
@MainActor
final class KeychainTokenStore: TokenStore {
  private let account: String
  /// nil: not read yet; .some(nil): read, nothing there.
  private var cached: String??

  init(server: URL) {
    account = server.absoluteString
  }

  private var query: [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: "com.andyzeng.trippack.agent",
      kSecAttrAccount as String: account,
    ]
  }

  func read() -> String? {
    if let cached { return cached }
    var search = query
    search[kSecReturnData as String] = true
    search[kSecMatchLimit as String] = kSecMatchLimitOne
    var result: CFTypeRef?
    let token =
      SecItemCopyMatching(search as CFDictionary, &result) == errSecSuccess
      ? (result as? Data).flatMap { String(data: $0, encoding: .utf8) } : nil
    cached = .some(token)
    return token
  }

  func save(_ token: String) {
    SecItemDelete(query as CFDictionary)
    var item = query
    item[kSecValueData as String] = Data(token.utf8)
    item[kSecAttrLabel as String] = "TripPack 助手密钥"
    SecItemAdd(item as CFDictionary, nil)
    cached = .some(token)
  }

  func delete() {
    SecItemDelete(query as CFDictionary)
    cached = .some(nil)
  }
}
