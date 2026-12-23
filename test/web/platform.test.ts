import { describe, expect, it } from 'vitest';
import { inAppBrowserName, isApplePlatform, isMacApp, parseInviteToken } from '../../src/web/lib/platform';
import { MAC_UA, WECHAT_UA } from './fixtures';

const TOKEN = 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789_-abcde';

describe('parseInviteToken', () => {
  it('完整链接', () => expect(parseInviteToken(`https://trippack.example.workers.dev/invite/${TOKEN}`)).toBe(TOKEN));

  it('分享文字里的链接，前后有中文和换行', () =>
    expect(parseInviteToken(`在另一台设备上打开这个链接：\nhttps://trippack.example.workers.dev/invite/${TOKEN}\n`)).toBe(
      TOKEN,
    ));

  it('链接后面带斜杠或参数', () => {
    expect(parseInviteToken(`https://x.dev/invite/${TOKEN}/`)).toBe(TOKEN);
    expect(parseInviteToken(`https://x.dev/invite/${TOKEN}?from=sms`)).toBe(TOKEN);
  });

  it('只有 token，前后有空格', () => expect(parseInviteToken(`  ${TOKEN} `)).toBe(TOKEN));

  it('认不出来就是 null', () => {
    for (const t of ['', '你好', 'https://trippack.example.workers.dev/trips', 'abc']) expect(parseInviteToken(t)).toBeNull();
  });
});

describe('isMacApp', () => {
  it('只认 TripPackMac/ 标记', () => {
    expect(isMacApp(MAC_UA)).toBe(true);
    expect(
      isMacApp(
        'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Safari/605.1.15',
      ),
    ).toBe(false);
  });
});

describe('inAppBrowserName', () => {
  it('认出聊天 App 的内置浏览器', () => {
    expect(inAppBrowserName(WECHAT_UA)).toBe('微信');
    expect(
      inAppBrowserName(
        'Mozilla/5.0 (Linux; Android 14; 23013RK75C Build/UKQ1.230804.001; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/122.0.6261.120 Mobile Safari/537.36 XWEB/1220133 MMWEBSDK/20240404 MMWEBID/8547 MicroMessenger/8.0.49.2600(0x28003133) WeChat/arm64 Weixin NetType/WIFI Language/zh_CN ABI/arm64',
      ),
    ).toBe('微信');
    expect(
      inAppBrowserName(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 wxwork/4.1.30 MicroMessenger/7.0.1 Language/zh ColorScheme/Light',
      ),
    ).toBe('企业微信');
    expect(
      inAppBrowserName(
        'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 QQ/9.0.85.614 V1_IPH_SQ_9.0.85_1_APP_A Pixel/1179 Core/WKWebView NetType/WIFI QBWebViewType/1 WKType/1',
      ),
    ).toBe('QQ');
  });

  it('真正的浏览器是 null，QQ 浏览器不算 QQ', () => {
    for (const ua of [
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
      'Mozilla/5.0 (Linux; U; Android 14; zh-cn; V2241A Build/UP1A.231005.007) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/109.0.5414.86 MQQBrowser/14.9 Mobile Safari/537.36',
      MAC_UA,
    ])
      expect(inAppBrowserName(ua)).toBeNull();
  });
});

describe('isApplePlatform', () => {
  it('iPhone、iPad、Mac 和 Mac 版是；安卓、Windows 不是', () => {
    const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 Version/19.0 Mobile/15E148 Safari/604.1';
    const android = 'Mozilla/5.0 (Linux; Android 16; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36';
    const windows = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36';
    expect([iphone, MAC_UA, android, windows].map((ua) => isApplePlatform(ua))).toEqual([true, true, false, false]);
  });
});
