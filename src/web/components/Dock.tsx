import { Plus } from 'lucide-react';
import Toggle from './Toggle';

/** Floating bar at the bottom of list pages; without `onToggleOnlyUnpacked` it only has 添加. */
export default function Dock({
  onlyUnpacked = false,
  onToggleOnlyUnpacked,
  onAdd,
}: {
  onlyUnpacked?: boolean;
  onToggleOnlyUnpacked?(value: boolean): void;
  onAdd(): void;
}) {
  return (
    <div className={onToggleOnlyUnpacked ? 'dock' : 'dock add-only'}>
      {onToggleOnlyUnpacked ? <Toggle checked={onlyUnpacked} onCheckedChange={onToggleOnlyUnpacked} label="只看没装的" /> : null}
      <button type="button" className="add" onClick={onAdd}>
        <Plus className="i" aria-hidden="true" />
        添加
      </button>
    </div>
  );
}
