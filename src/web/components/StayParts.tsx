import { Copy, Globe, MapPin, Phone } from 'lucide-react';
import type { ItineraryItem } from '../../shared/types';
import { isApplePlatform } from '../lib/platform';
import { mapsUrl, telUrl } from '../lib/stays';
import { useUndo } from '../lib/undo';

/** Copies the confirmation number; `full` spells the number out inside the button. */
export function CopyConfirmation({ value, full }: { value: string; full?: boolean }) {
  const { show } = useUndo();
  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      show('已复制');
    } catch {
      show('没复制上，再试一次');
    }
  }
  return (
    <button type="button" className="stay-copy" aria-label={`复制确认号 ${value}`} onClick={() => void copy()}>
      {full ? <span className="stay-copy-text">确认号 {value}</span> : '复制'}
      <Copy className="i" aria-hidden="true" />
    </button>
  );
}

/** 地图 / 电话 / 网站, each only when the stay has it. */
export function StayLinks({ stay }: { stay: ItineraryItem }) {
  const map = mapsUrl(stay, isApplePlatform());
  const tel = telUrl(stay.phone);
  if (!map && !tel && !stay.website) return null;
  return (
    <div className="stay-links">
      {map ? (
        <a className="btn btn-quiet btn-sm" href={map} target="_blank" rel="noreferrer">
          <MapPin className="i" aria-hidden="true" />
          地图
        </a>
      ) : null}
      {tel ? (
        <a className="btn btn-quiet btn-sm" href={tel}>
          <Phone className="i" aria-hidden="true" />
          电话
        </a>
      ) : null}
      {stay.website ? (
        <a className="btn btn-quiet btn-sm" href={stay.website} target="_blank" rel="noreferrer">
          <Globe className="i" aria-hidden="true" />
          网站
        </a>
      ) : null}
    </div>
  );
}
