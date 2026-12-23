import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ItineraryInput, ItineraryPatch } from '../../src/shared/schemas';

const stay = (over: Record<string, unknown> = {}) => ItineraryInput.safeParse({ type: 'lodging', title: 'Example Grand Hotel', ...over });

describe('住宿的照片、电话、网站', () => {
  it('不填时是空的', () => {
    expect(stay().data).toMatchObject({ imageUrl: null, phone: '', website: '' });
  });

  it('接受 https 链接和常见写法的电话', () => {
    const imageUrl = 'https://img.example.com/hotel/main.jpg?w=1200&fit=crop';
    const parsed = stay({ imageUrl, phone: ' +1 (303) 555-0100 ', website: 'https://www.example.com/denver' });
    expect(parsed.data).toMatchObject({ imageUrl, phone: '+1 (303) 555-0100', website: 'https://www.example.com/denver' });
  });

  it.each(['http://example.com/a.jpg', 'data:image/png;base64,AAAA', 'javascript:alert(1)', '/a.jpg', 'https://', 'https://a b.com/x.jpg', ''])(
    '照片链接不收 %j',
    (imageUrl) => {
      expect(stay({ imageUrl }).success).toBe(false);
    },
  );

  it.each(['http://example.com', 'www.example.com', 'javascript:alert(1)'])('网站不收 %j', (website) => {
    expect(stay({ website }).success).toBe(false);
  });

  it('太长的不收', () => {
    const url = (n: number) => 'https://example.com/'.padEnd(n, 'a');
    expect([stay({ imageUrl: url(1000) }).success, stay({ imageUrl: url(1001) }).success]).toEqual([true, false]);
    expect([stay({ website: url(500) }).success, stay({ website: url(501) }).success]).toEqual([true, false]);
    expect([stay({ phone: '1'.repeat(40) }).success, stay({ phone: '1'.repeat(41) }).success]).toEqual([true, false]);
  });

  it.each(['303-555-0100 ext 5', '1;2', '打前台'])('电话不收 %j', (phone) => {
    expect(stay({ phone }).success).toBe(false);
  });

  it('修改时可以只给其中一个，也可以清掉', () => {
    expect(ItineraryPatch.parse({ phone: '' })).toEqual({ phone: '' });
    expect(ItineraryPatch.parse({ imageUrl: null, website: '' })).toEqual({ imageUrl: null, website: '' });
  });

  it('规则写进给 agent 看的 JSON Schema', () => {
    const { properties } = z.toJSONSchema(ItineraryInput, { io: 'input', unrepresentable: 'any' }) as any;
    expect(JSON.stringify(properties.imageUrl)).toContain('^https:');
    expect(JSON.stringify(properties.website)).toContain('https:');
    expect(properties.phone).toMatchObject({ maxLength: 40, pattern: expect.any(String) });
  });
});
