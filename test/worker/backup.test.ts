import { env } from 'cloudflare:workers';
import { describe, expect, it } from 'vitest';
import type { ExportDoc } from '../../src/shared/schemas';
import { countingD1, makeApp, ownerClient } from './helpers';

const app = makeApp();
const strip = (doc: ExportDoc) => ({ ...doc, exportedAt: '' });

describe('backup', () => {
  it('导出带附件文件名，不含 passkey 和会话', async () => {
    const api = await ownerClient(app);
    const res = await api.get('/api/export');
    expect(res.headers.get('content-disposition')).toMatch(/^attachment; filename="trippack-backup-\d{4}-\d{2}-\d{2}\.json"$/);
    const doc = await res.json<Record<string, unknown>>();
    expect(Object.keys(doc).sort()).toEqual(['app', 'exportedAt', 'modules', 'owners', 'settings', 'trips', 'version']);
  });

  it('导出再导入，内容一字不差', async () => {
    const api = await ownerClient(app);
    await api.post('/api/dev/sample-data');
    const before = await api.json<ExportDoc>('/api/export');
    expect(before.trips).toHaveLength(3);
    await api.del(`/api/modules/${before.modules[0].id}`);
    const res = await api.post('/api/import', before);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ modules: 13, trips: 3 });
    expect(strip(await api.json<ExportDoc>('/api/export'))).toEqual(strip(before));
  });

  it('备份带着住宿的照片、电话、网站；没有这几项的旧备份也能导入', async () => {
    const api = await ownerClient(app);
    const { ski } = await (await api.post('/api/dev/sample-data')).json<{ ski: string }>();
    const media = { imageUrl: 'https://img.example.com/a.jpg', phone: '+1 303-555-0100', website: 'https://www.example.com' };
    await api.post(`/api/trips/${ski}/itinerary`, { type: 'lodging', title: 'Example Grand Hotel', ...media });
    const doc = await api.json<ExportDoc>('/api/export');
    const stayIn = (d: ExportDoc) => d.trips.flatMap((t) => t.itinerary).find((i) => i.title === 'Example Grand Hotel');
    expect(stayIn(doc)).toMatchObject(media);
    expect((await api.post('/api/import', doc)).status).toBe(200);
    expect(stayIn(await api.json<ExportDoc>('/api/export'))).toMatchObject(media);

    const old = structuredClone(doc) as any;
    for (const t of old.trips) for (const i of t.itinerary) for (const k of Object.keys(media)) delete i[k];
    expect((await api.post('/api/import', old)).status).toBe(200);
    expect(stayIn(await api.json<ExportDoc>('/api/export'))).toMatchObject({ imageUrl: null, phone: '', website: '' });
  });

  it('坏文件返回 400，原数据一字不差', async () => {
    const api = await ownerClient(app);
    await api.post('/api/dev/sample-data');
    const before = await api.json<ExportDoc>('/api/export');
    const notJson = await app.request(
      'http://localhost/api/import',
      {
        method: 'POST',
        body: 'not json',
        headers: { 'content-type': 'application/json', 'x-trippack': '1', cookie: api.cookie! },
      },
      env,
    );
    expect([notJson.status, (await notJson.json<{ error: string }>()).error]).toEqual([400, '不是有效的备份文件']);
    expect((await api.post('/api/import', { ...before, version: 2 })).status).toBe(400);
    const brokenLeg = structuredClone(before);
    brokenLeg.trips[0].items[0].legId = 'nope';
    const broken = await api.post('/api/import', brokenLeg);
    expect(broken.status).toBe(400);
    expect((await broken.json<{ error: string }>()).error).toMatch(/^备份文件内容不完整：/);
    const dupIds = structuredClone(before);
    dupIds.modules[1].id = dupIds.modules[0].id;
    for (const item of dupIds.modules[1].items) item.moduleId = dupIds.modules[0].id;
    const dup = await api.post('/api/import', dupIds); // passes the reference check, fails inside the batch after the deletes
    expect([dup.status, (await dup.json<{ error: string }>()).error]).toEqual([400, '导入失败，数据没有改动']);
    expect(strip(await api.json<ExportDoc>('/api/export'))).toEqual(strip(before));
  });

  it('导入时按名字找回主人', async () => {
    const api = await ownerClient(app);
    await api.post('/api/dev/sample-data');
    const doc = await api.json<ExportDoc>('/api/export');
    const andyId = doc.owners[0].id;
    const moved = structuredClone(doc);
    moved.owners = [
      { id: 'ghost', name: 'Andy' },
      { id: 'stranger', name: 'Nobody' },
    ];
    for (const t of moved.trips) {
      for (const x of t.travelers) {
        if (x.ownerId === andyId) x.ownerId = 'ghost';
        if (x.name === 'Mia') x.ownerId = 'stranger';
      }
    }
    expect((await api.post('/api/import', moved)).status).toBe(200);
    const after = await api.json<ExportDoc>('/api/export');
    const travelers = after.trips.flatMap((t) => t.travelers);
    expect(travelers.filter((x) => x.name === 'Andy').every((x) => x.ownerId === andyId)).toBe(true);
    expect(travelers.find((x) => x.name === 'Mia')!.ownerId).toBeNull();
  });

  it('D1 查询预算：导入（种子模块加三趟样例）不超过 20 次', async () => {
    const counter = countingD1(env.DB);
    const api = await ownerClient(app, { DB: counter.db });
    await api.post('/api/dev/sample-data');
    const doc = await api.json<ExportDoc>('/api/export');
    counter.reset();
    expect((await api.post('/api/import', doc)).status).toBe(200);
    expect(counter.count()).toBeLessThanOrEqual(20);
    counter.reset();
    await api.get('/api/export');
    expect(counter.count()).toBeLessThanOrEqual(20);
  });
});
