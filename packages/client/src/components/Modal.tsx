import { useEffect, useRef, type ReactNode } from 'react';

interface Props {
  title: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  onClose?: () => void;
  /** Required decisions show a "Hide" button instead of closing. */
  onHide?: () => void;
  tone?: 'default' | 'alert';
}

export function Modal({ title, children, footer, onClose, onHide, tone = 'default' }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') (onClose ?? onHide)?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, onHide]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className={`modal modal-${tone}`}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        ref={ref}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-head">
          <h2>{title}</h2>
          {onHide && (
            <button className="btn btn-ghost btn-small" onClick={onHide} title="Look at the table, then come back">
              Hide
            </button>
          )}
          {onClose && (
            <button className="btn btn-ghost btn-small" onClick={onClose} aria-label="Close">
              ✕
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}
