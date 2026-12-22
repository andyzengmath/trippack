import Foundation

/// Shown in the window when TripPack can't be reached: a title, the reason, and a Retry link back to `retryURL`.
/// Colors are the web app's default theme (src/web/theme/tokens.ts), light and dark.
func errorPageHTML(message: String, retryURL: URL) -> String {
  """
  <!doctype html>
  <html lang="zh-CN">
  <head>
  <meta charset="utf-8">
  <title>连不上 TripPack</title>
  <style>
    :root { color-scheme: light dark; --bg: #F4F6F6; --ink: #0F172A; --ink-2: #475569; --accent: #0F766E; --accent-ink: #FFFFFF; }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #0A1413; --ink: #F1F5F9; --ink-2: #CBD5E1; --accent: #2DD4BF; --accent-ink: #04201C; }
    }
    html, body { height: 100%; margin: 0; }
    body { display: grid; place-items: center; background: var(--bg); color: var(--ink);
      font: 15px/1.6 -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif; }
    main { max-width: 420px; padding: 24px; text-align: center; }
    h1 { margin: 0 0 8px; font-size: 22px; }
    p { margin: 0 0 24px; color: var(--ink-2); }
    a { display: inline-flex; align-items: center; justify-content: center; min-width: 120px; min-height: 44px;
      padding: 0 20px; border-radius: 12px; background: var(--accent); color: var(--accent-ink);
      font-weight: 600; text-decoration: none; }
    a:focus-visible { outline: 3px solid var(--ink); outline-offset: 2px; }
  </style>
  </head>
  <body data-error-page>
  <main>
    <h1>连不上 TripPack</h1>
    <p>\(escapeHTML(message))</p>
    <a href="\(escapeHTML(retryURL.absoluteString))">重试</a>
  </main>
  </body>
  </html>
  """
}

private func escapeHTML(_ text: String) -> String {
  text.replacingOccurrences(of: "&", with: "&amp;")
    .replacingOccurrences(of: "<", with: "&lt;")
    .replacingOccurrences(of: ">", with: "&gt;")
    .replacingOccurrences(of: "\"", with: "&quot;")
    .replacingOccurrences(of: "'", with: "&#39;")
}
