import type { TripDetail } from '../../src/shared/api';
import type { Check, ItineraryItem, Traveler, TripItem } from '../../src/shared/types';

const STAMP = '2027-01-01T00:00:00.000Z';

const traveler = (tripId: string, id: string, name: string, ownerId: string | null, sort: number): Traveler => ({
  id,
  tripId,
  name,
  ownerId,
  sort,
});

const itinerary = (tripId: string, over: Partial<ItineraryItem> & Pick<ItineraryItem, 'id' | 'type'>): ItineraryItem => ({
  tripId,
  title: '',
  startAt: null,
  endAt: null,
  startTz: null,
  endTz: null,
  fromPlace: '',
  toPlace: '',
  fromCountry: null,
  toCountry: null,
  address: '',
  vendor: '',
  confirmation: '',
  travelerIds: null,
  hasKitchen: null,
  note: '',
  externalRef: null,
  imageUrl: null,
  phone: '',
  website: '',
  ...over,
});

let sortCounter = 0;
const item = (tripId: string, over: Partial<TripItem> & Pick<TripItem, 'id' | 'name' | 'category'>): TripItem => ({
  tripId,
  legId: 'out',
  sourceModuleId: 'm-core',
  sourceItemId: null,
  kind: 'pack',
  per: 'each',
  visibility: 'private',
  qty: { type: 'fixed', n: 1 },
  phase: 'outbound',
  noReturn: false,
  note: '',
  assigneeId: null,
  toBuy: false,
  undecided: false,
  skip: false,
  edited: false,
  stale: false,
  sort: ++sortCounter,
  deletedAt: null,
  ...over,
});

/** Colorado ski trip, 2027-02-13 to 02-23 (11 days), Andy (owner) + Mia + Leo; no checks yet. */
export function skiDetail(): TripDetail {
  const t = 'trip1';
  return {
    trip: {
      id: t,
      name: 'Colorado 滑雪',
      startDate: '2027-02-13',
      endDate: '2027-02-23',
      destinations: [{ city: 'Denver', country: 'US' }],
      homeCountry: 'US',
      tags: ['滑雪', '火锅'],
      theme: null,
      moduleOverrides: {},
      createdAt: STAMP,
      updatedAt: STAMP,
    },
    travelers: [traveler(t, 'tA', 'Andy', 'o1', 0), traveler(t, 'tL', 'Mia', null, 1), traveler(t, 'tZ', 'Leo', null, 2)],
    legs: [
      { id: 'out', tripId: t, kind: 'outbound', name: '出发', sort: 0 },
      { id: 'ret', tripId: t, kind: 'return', name: '回程', sort: 1 },
    ],
    itinerary: [
      itinerary(t, {
        id: 'it-lodging',
        type: 'lodging',
        title: 'Breckenridge 小木屋',
        vendor: 'Airbnb',
        startAt: '2027-02-13T16:00:00-07:00',
        endAt: '2027-02-23T10:00:00-07:00',
        startTz: 'America/Denver',
        endTz: 'America/Denver',
        address: 'Breckenridge, CO',
      }),
      itinerary(t, {
        id: 'it-flight',
        type: 'flight',
        title: 'UA 1234',
        startAt: '2027-02-13T08:00:00-05:00',
        endAt: '2027-02-13T10:30:00-07:00',
        startTz: 'America/New_York',
        endTz: 'America/Denver',
        fromPlace: 'JFK',
        toPlace: 'DEN',
        fromCountry: 'US',
        toCountry: 'US',
      }),
    ],
    items: [
      item(t, { id: 'i-passport', name: '护照', category: '证件和卡' }),
      item(t, { id: 'i-hdmi', name: 'HDMI 线', category: '电子', per: 'group', skip: true }),
      item(t, { id: 'i-pants', name: '内裤', category: '衣物', qty: { type: 'per_day', k: 0 } }),
      item(t, { id: 'i-goggles', name: '雪镜', category: '滑雪', sourceModuleId: 'm-ski', visibility: 'public' }),
      item(t, {
        id: 'i-mask',
        name: '面罩',
        category: '滑雪',
        sourceModuleId: 'm-ski',
        visibility: 'public',
        qty: { type: 'fixed', n: 2 },
      }),
      item(t, {
        id: 'i-poles',
        name: '雪杖',
        category: '滑雪',
        sourceModuleId: 'm-ski',
        visibility: 'public',
        toBuy: true,
        undecided: true,
        note: '买一个短一点的？',
      }),
      item(t, {
        id: 'i-hotpot',
        name: '火锅底料',
        category: '食材',
        sourceModuleId: 'm-hotpot',
        per: 'group',
        visibility: 'public',
        assigneeId: 'tL',
      }),
      item(t, {
        id: 'i-eggs',
        name: '鸡蛋',
        category: '食材',
        sourceModuleId: 'm-kitchen',
        per: 'group',
        visibility: 'public',
        noReturn: true,
      }),
      item(t, { id: 'i-checkin', name: '线上值机', category: '其他', kind: 'todo', sourceModuleId: 'm-flight' }),
      item(t, {
        id: 'i-sauce',
        name: '带回的调料',
        category: '食材',
        sourceModuleId: null,
        per: 'group',
        visibility: 'public',
        phase: 'return',
        legId: 'ret',
      }),
    ],
    checks: [],
    modules: [
      { id: 'm-core', name: '基础必备', suggested: true, override: null, active: true },
      { id: 'm-flight', name: '坐飞机', suggested: true, override: null, active: true },
      { id: 'm-ski', name: '滑雪', suggested: true, override: null, active: true },
      { id: 'm-hotpot', name: '火锅', suggested: true, override: null, active: true },
      { id: 'm-kitchen', name: '有厨房', suggested: true, override: null, active: true },
      { id: 'm-home', name: '回国', suggested: false, override: null, active: false },
    ],
    facts: {
      hasFlight: true,
      international: false,
      longFlight: false,
      hasCar: false,
      kitchen: true,
      countries: ['US'],
      tags: ['滑雪', '火锅'],
      days: 11,
    },
    theme: 'ski',
    days: 11,
    me: 'tA',
  };
}

/** Going home to Shanghai: one traveler, a JFK → PVG flight, a few items. */
export function homeDetail(): TripDetail {
  const t = 'trip2';
  return {
    trip: {
      id: t,
      name: '回国 · 上海',
      startDate: '2027-01-20',
      endDate: '2027-02-09',
      destinations: [{ city: '上海', country: 'CN' }],
      homeCountry: 'US',
      tags: [],
      theme: null,
      moduleOverrides: {},
      createdAt: STAMP,
      updatedAt: STAMP,
    },
    travelers: [traveler(t, 'tA', 'Andy', 'o1', 0)],
    legs: [
      { id: 'out', tripId: t, kind: 'outbound', name: '出发', sort: 0 },
      { id: 'ret', tripId: t, kind: 'return', name: '回程', sort: 1 },
    ],
    itinerary: [
      itinerary(t, {
        id: 'it-ua857',
        type: 'flight',
        title: 'UA 857',
        startAt: '2027-01-20T13:00:00-05:00',
        endAt: '2027-01-21T17:30:00+08:00',
        startTz: 'America/New_York',
        endTz: 'Asia/Shanghai',
        fromPlace: 'JFK',
        toPlace: 'PVG',
        fromCountry: 'US',
        toCountry: 'CN',
      }),
    ],
    items: [
      item(t, { id: 'h-passport', name: '护照', category: '证件和卡' }),
      item(t, { id: 'h-powerbank', name: '充电宝', category: '电子' }),
      item(t, {
        id: 'h-gift',
        name: '给爸妈的礼物',
        category: '带给家里',
        sourceModuleId: 'm-home',
        per: 'group',
        noReturn: true,
      }),
      item(t, { id: 'h-checkin', name: '线上值机', category: '其他', kind: 'todo', sourceModuleId: 'm-flight' }),
    ],
    checks: [],
    modules: [
      { id: 'm-core', name: '基础必备', suggested: true, override: null, active: true },
      { id: 'm-flight', name: '坐飞机', suggested: true, override: null, active: true },
      { id: 'm-home', name: '回国', suggested: true, override: null, active: true },
    ],
    facts: {
      hasFlight: true,
      international: true,
      longFlight: true,
      hasCar: false,
      kitchen: false,
      countries: ['CN'],
      tags: [],
      days: 21,
    },
    theme: 'home',
    days: 21,
    me: 'tA',
  };
}

/** A copy of `d` with these checks added: [item name, travelerKey, leg id]. */
export function withChecks(d: TripDetail, checks: [name: string, travelerKey: string, legId: 'out' | 'ret'][]): TripDetail {
  const added: Check[] = checks.map(([name, travelerKey, legId]) => {
    const found = d.items.find((i) => i.name === name);
    if (!found) throw new Error(`fixture has no item named ${name}`);
    return { tripItemId: found.id, travelerKey, legId, checkedBy: 'o1', checkedAt: STAMP };
  });
  return { ...d, checks: [...d.checks, ...added] };
}

/** The Mac app's WKWebView user agent: WebKit's default plus the app's `TripPackMac/<version>` marker. */
export const MAC_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) TripPackMac/1.0';

/** A link tapped in a WeChat chat on iPhone opens in WeChat's own WKWebView, which can't use passkeys. */
export const WECHAT_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 MicroMessenger/8.0.54(0x18003637) NetType/WIFI Language/zh_CN';
