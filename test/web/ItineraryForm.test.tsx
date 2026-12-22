import { fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { fakeApi } from './fakeApi';
import { skiDetail } from './fixtures';
import { renderApp } from './render';

const formApi = () =>
  fakeApi({
    getTrip: vi.fn(async () => skiDetail()),
    addItinerary: vi.fn(async () => skiDetail()),
    deleteItinerary: vi.fn(async () => skiDetail()),
  });

describe('行程项表单', () => {
  it('航班：本地时间加时区，存成带偏移的时间', async () => {
    const api = formApi();
    const { router } = renderApp('/trips/trip1/itinerary/new?type=flight', api);
    fireEvent.change(await screen.findByLabelText('航班号'), { target: { value: 'UA 857' } });
    fireEvent.change(screen.getByLabelText('起飞时间'), { target: { value: '2026-02-13T13:00' } });
    fireEvent.change(screen.getByLabelText('起飞时区'), { target: { value: 'America/New_York' } });
    fireEvent.change(screen.getByLabelText('到达时间'), { target: { value: '2026-02-14T17:30' } });
    fireEvent.change(screen.getByLabelText('到达时区'), { target: { value: 'Asia/Shanghai' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() =>
      expect(api.addItinerary).toHaveBeenCalledWith(
        'trip1',
        expect.objectContaining({
          type: 'flight',
          title: 'UA 857',
          startAt: '2026-02-13T13:00:00-05:00',
          endAt: '2026-02-14T17:30:00+08:00',
          startTz: 'America/New_York',
          endTz: 'Asia/Shanghai',
          fromCountry: 'US',
          toCountry: 'US',
        }),
      ),
    );
    await waitFor(() => expect(router.state.location.pathname).toBe('/trips/trip1'));
  });

  it('到达早于起飞：提示，不保存', async () => {
    const api = formApi();
    renderApp('/trips/trip1/itinerary/new?type=flight', api);
    fireEvent.change(await screen.findByLabelText('起飞时间'), { target: { value: '2026-02-13T13:00' } });
    fireEvent.change(screen.getByLabelText('起飞时区'), { target: { value: 'America/New_York' } });
    fireEvent.change(screen.getByLabelText('到达时间'), { target: { value: '2026-02-13T09:00' } });
    fireEvent.change(screen.getByLabelText('到达时区'), { target: { value: 'America/New_York' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('结束时间不能早于开始时间')).toBeTruthy();
    expect(api.addItinerary).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('到达时间')));
    expect(screen.getByLabelText('到达时间').getAttribute('aria-describedby')).toBeTruthy();
  });

  it('住宿填 Airbnb，默认有厨房', async () => {
    renderApp('/trips/trip1/itinerary/new?type=lodging', formApi());
    const kitchen = await screen.findByRole('switch', { name: '有厨房' });
    expect(kitchen.getAttribute('aria-checked')).toBe('false');
    fireEvent.change(screen.getByLabelText('商家'), { target: { value: 'Airbnb' } });
    expect(screen.getByRole('switch', { name: '有厨房' }).getAttribute('aria-checked')).toBe('true');
  });

  it('编辑已有的航班：按它的时区回填本地时间', async () => {
    renderApp('/trips/trip1/itinerary/it-flight', formApi());
    expect(((await screen.findByLabelText('起飞时间')) as HTMLInputElement).value).toBe('2027-02-13T08:00');
    expect((screen.getByLabelText('起飞时区') as HTMLSelectElement).value).toBe('America/New_York');
    expect((screen.getByLabelText('到达时间') as HTMLInputElement).value).toBe('2027-02-13T10:30');
    expect((screen.getByLabelText('到达时区') as HTMLSelectElement).value).toBe('America/Denver');
  });

  it('删除后可以撤销：用原来的数据重新添加', async () => {
    const api = formApi();
    renderApp('/trips/trip1/itinerary/it-flight', api);
    fireEvent.click(await screen.findByRole('button', { name: '删除' }));
    expect(await screen.findByText('已删除「JFK → DEN」')).toBeTruthy();
    expect(api.deleteItinerary).toHaveBeenCalledWith('it-flight');
    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    await waitFor(() =>
      expect(api.addItinerary).toHaveBeenCalledWith(
        'trip1',
        expect.objectContaining({ type: 'flight', title: 'UA 1234', fromPlace: 'JFK', toPlace: 'DEN', startAt: '2027-02-13T08:00:00-05:00' }),
      ),
    );
  });
});
