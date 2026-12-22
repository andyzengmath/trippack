import { describe, expect, it } from 'vitest';
import { type TripView, buildReturnView, buildTripView, travelerKeyFor } from '../../src/web/lib/tripView';
import { skiDetail, withChecks } from './fixtures';

const d = skiDetail();
const rowsOf = (v: TripView) => v.packing.groups.flatMap((g) => g.rows);

describe('行程视图', () => {
  it('Andy 的行李：私人每人一份的只给主人，数量标签按适用人数', () => {
    const v = buildTripView(d, { me: 'tA', onlyUnpacked: false }, 2027);
    expect(rowsOf(v).find((r) => r.label === '面罩')!.qtyLabel).toBe('×2/人');
    expect(rowsOf(v).find((r) => r.label === '内裤')!.qtyLabel).toBe('×11');
    expect(rowsOf(v).find((r) => r.label === '火锅底料')).toMatchObject({ travelerKey: '*', assigneeName: 'Mia' });
    expect(v.packing.groups.map((g) => g.category)).toEqual(['证件和卡', '电子', '衣物', '滑雪', '食材']);
    expect([v.packing.done, v.packing.total, v.dateLabel, v.peopleLabel]).toEqual([0, 6, '2/13–2/23', '3 人']);
  });

  it('切到朋友 Mia：看不到护照和内裤', () => {
    const labels = rowsOf(buildTripView(d, { me: 'tL', onlyUnpacked: false }, 2027)).map((r) => r.label);
    expect(labels).not.toContain('护照');
    expect(labels).not.toContain('内裤');
    expect(labels).toContain('雪镜');
  });

  it('出发前：待办和要买；要买的不出现在行李里', () => {
    const v = buildTripView(d, { me: 'tA', onlyUnpacked: false }, 2027);
    expect(v.before.rows.map((r) => [r.label, r.kind, r.undecided])).toEqual([
      ['线上值机', 'todo', false],
      ['买：雪杖', 'buy', true],
    ]);
    expect(v.before.remaining).toBe(2);
    expect(rowsOf(v).some((r) => r.label === '雪杖')).toBe(false);
  });

  it('出发前：待办勾在出发段上算完成', () => {
    const v = buildTripView(withChecks(d, [['线上值机', 'tA', 'out']]), { me: 'tA', onlyUnpacked: false }, 2027);
    expect(v.before.rows[0]).toMatchObject({ label: '线上值机', done: true, travelerKey: 'tA', legId: 'out' });
    expect(v.before.remaining).toBe(1);
  });

  it('只看没装的：已勾和这次不带的都藏起来；全部勾完显示都装好了', () => {
    const v1 = buildTripView(withChecks(d, [['护照', 'tA', 'out']]), { me: 'tA', onlyUnpacked: true }, 2027);
    const labels = rowsOf(v1).map((r) => r.label);
    expect(labels).not.toContain('护照');
    expect(labels).not.toContain('HDMI 线');
    expect(labels).toContain('雪镜');
    const all = withChecks(d, [
      ['护照', 'tA', 'out'],
      ['内裤', 'tA', 'out'],
      ['雪镜', 'tA', 'out'],
      ['面罩', 'tA', 'out'],
      ['火锅底料', '*', 'out'],
      ['鸡蛋', '*', 'out'],
    ]);
    const done = buildTripView(all, { me: 'tA', onlyUnpacked: true }, 2027);
    expect(done.packing.allPacked).toBe(true);
    expect(done.packing.groups).toEqual([]);
  });

  it('别人勾的不算我的；全队一份的谁勾都算', () => {
    const v = buildTripView(withChecks(d, [['雪镜', 'tL', 'out'], ['鸡蛋', '*', 'out']]), { me: 'tA', onlyUnpacked: false }, 2027);
    expect(rowsOf(v).find((r) => r.label === '雪镜')!.checked).toBe(false);
    expect(rowsOf(v).find((r) => r.label === '鸡蛋')!.checked).toBe(true);
    expect(v.packing.done).toBe(1);
  });

  it('行程项按开始时间排，没时间的放最后', () => {
    const noTime = { ...d.itinerary[0], id: 'it-none', startAt: null, endAt: null };
    const v = buildTripView({ ...d, itinerary: [noTime, ...d.itinerary] }, { me: 'tA', onlyUnpacked: false }, 2027);
    expect(v.itinerary.map((i) => i.id)).toEqual(['it-flight', 'it-lodging', 'it-none']);
  });

  it('回程卡的计数', () => {
    const v = buildTripView(
      withChecks(d, [['护照', 'tA', 'out'], ['火锅底料', '*', 'out'], ['鸡蛋', '*', 'out'], ['护照', 'tA', 'ret']]),
      { me: 'tA', onlyUnpacked: false },
      2027,
    );
    expect(v.ret).toEqual({ packedBack: { done: 1, total: 2 }, bringBack: { done: 0, total: 1 } });
  });
});

describe('退房检查', () => {
  it('退房检查：去程勾过的减去不带回的，加上要带回的', () => {
    const r = buildReturnView(withChecks(d, [['护照', 'tA', 'out'], ['火锅底料', '*', 'out'], ['鸡蛋', '*', 'out']]), {
      me: 'tA',
      onlyUnpacked: false,
    });
    expect(r.packedBack.flatMap((g) => g.rows).map((x) => x.label)).toEqual(['护照', '火锅底料']);
    expect(r.bringBack.map((x) => x.label)).toEqual(['带回的调料']);
    expect(r.packedBack.flatMap((g) => g.rows).every((x) => x.legId === 'ret' && !x.checked)).toBe(true);
    expect([r.done, r.total, r.allPacked]).toEqual([0, 3, false]);
  });

  it('回程段上勾过的算装好；只看没装的会藏起来', () => {
    const checked = withChecks(d, [['护照', 'tA', 'out'], ['护照', 'tA', 'ret'], ['带回的调料', '*', 'ret']]);
    const all = buildReturnView(checked, { me: 'tA', onlyUnpacked: false });
    expect([all.done, all.total, all.allPacked]).toEqual([2, 2, true]);
    const left = buildReturnView(checked, { me: 'tA', onlyUnpacked: true });
    expect(left.packedBack).toEqual([]);
    expect(left.bringBack).toEqual([]);
  });
});

describe('travelerKeyFor', () => {
  it('全队一份是 *；适用于 me 的是 me；不适用的是 null', () => {
    const byId = (id: string) => d.items.find((i) => i.id === id)!;
    expect(travelerKeyFor(byId('i-hotpot'), 'tL', d.travelers)).toBe('*');
    expect(travelerKeyFor(byId('i-goggles'), 'tZ', d.travelers)).toBe('tZ');
    expect(travelerKeyFor(byId('i-passport'), 'tL', d.travelers)).toBeNull();
  });
});
