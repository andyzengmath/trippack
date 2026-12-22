import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import type { ThemeId } from '../../shared/types';

/** Bottom sheet on phones (centred dialog from 640px); built on Radix Dialog. */
export default function Sheet({
  open,
  onOpenChange,
  title,
  theme = 'default',
  footer,
  children,
}: {
  open: boolean;
  onOpenChange(open: boolean): void;
  title: string;
  /** Keeps the trip's colours inside the portal. */
  theme?: ThemeId;
  footer?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <div data-theme={theme}>
          <Dialog.Overlay className="sheet-overlay" />
          <Dialog.Content className="sheet" aria-describedby={undefined}>
            <div className="sheet-head">
              <Dialog.Title className="sheet-title">{title}</Dialog.Title>
              <Dialog.Close className="icon-btn sheet-close" aria-label="关闭">
                <X className="i" aria-hidden="true" />
              </Dialog.Close>
            </div>
            <div className="sheet-body">{children}</div>
            {footer ? <div className="sheet-foot">{footer}</div> : null}
          </Dialog.Content>
        </div>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
