import * as D from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  controllerContext,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  controllerContext?: string;
  children: ReactNode;
}) {
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <D.Root open={open} onOpenChange={onOpenChange}>
      <D.Portal>
        <D.Overlay className="dialog-overlay" />
        <D.Content
          className="dialog-content"
          data-controller-dialog={controllerContext}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            returnFocus.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={(event) => {
            const target = returnFocus.current;
            if (
              target?.isConnected &&
              target !== document.body &&
              !target.matches(':disabled')
            ) {
              event.preventDefault();
              target.focus({ preventScroll: true });
            }
          }}
        >
          <div className="dialog-heading">
            <D.Title>{title}</D.Title>
            <D.Close
              className="button button-ghost button-icon"
              aria-label="Закрыть"
            >
              <X size={20} />
            </D.Close>
          </div>
          <D.Description className={description ? 'muted' : 'sr-only'}>
            {description || title}
          </D.Description>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
