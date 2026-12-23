/** The Mac app (mac/) adds `TripPackMac/<version>` to its user agent. Only for choosing UI, never for security. */
export function isMacApp(userAgent: string = navigator.userAgent): boolean {
  return userAgent.includes('TripPackMac/');
}

/** iPhone, iPad and Mac, which have Apple Maps. Only for choosing links. */
export function isApplePlatform(userAgent: string = navigator.userAgent): boolean {
  return /iPhone|iPad|Macintosh/.test(userAgent);
}

/** Chat apps open links in their own web view, which can't use passkeys; QQ's marker must not match QQ 浏览器's `MQQBrowser/`. */
const IN_APP_BROWSERS: [marker: RegExp, app: string][] = [
  [/\bwxwork\//i, '企业微信'],
  [/\bMicroMessenger\//i, '微信'],
  [/\bQQ\//, 'QQ'],
  [/\bDingTalk\b/i, '钉钉'],
  [/\b(Lark|Feishu)\//i, '飞书'],
  [/weibo/i, '微博'],
  [/\bLine\//, 'LINE'],
  [/\bFB(AN|AV)\//, 'Facebook'],
  [/\bInstagram\b/, 'Instagram'],
];

/** Which app's built-in browser this page is open in (WeChat and the like), or null in a real browser. Only for choosing UI. */
export function inAppBrowserName(userAgent: string = navigator.userAgent): string | null {
  return IN_APP_BROWSERS.find(([marker]) => marker.test(userAgent))?.[1] ?? null;
}

const TOKEN_CHARS = '[A-Za-z0-9_-]{20,200}';
const IN_LINK = new RegExp(`/invite/(${TOKEN_CHARS})(?![A-Za-z0-9_-])`);
const BARE = new RegExp(`^${TOKEN_CHARS}$`);

/** The token of a pasted device link (`…/invite/<token>`, even inside other text), or a bare token; else null. */
export function parseInviteToken(text: string): string | null {
  const inLink = IN_LINK.exec(text);
  if (inLink) return inLink[1];
  const bare = text.trim();
  return BARE.test(bare) ? bare : null;
}
