import * as Dialog from '@radix-ui/react-dialog';
import type { ThemeId } from '../../shared/types';

/** Confirmation for the few irreversible actions; the body names the thing affected. */
export default function ConfirmDialog({
  open,
  title,
  body,
  confirmText,
  onConfirm,
  onCancel,
  danger = true,
  theme = 'default',
}: {
  open: boolean;
  title: string;
  body: string;
  confirmText: string;
  onConfirm(): void;
  onCancel(): void;
  danger?: boolean;
  theme?: ThemeId;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={(next) => !next && onCancel()}>
      <Dialog.Portal>
        <div data-theme={theme}>
          <Dialog.Overlay className="sheet-overlay" />
          <Dialog.Content className="confirm">
            <Dialog.Title className="confirm-title">{title}</Dialog.Title>
            <Dialog.Description className="confirm-body">{body}</Dialog.Description>
            <div className="confirm-actions">
              <Dialog.Close className="btn btn-quiet flex-1">取消</Dialog.Close>
              <button type="button" className={`btn flex-1 ${danger ? 'btn-warn' : 'btn-primary'}`} onClick={onConfirm}>
                {confirmText}
              </button>
            </div>
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
