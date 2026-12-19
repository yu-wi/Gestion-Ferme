import { useLayoutEffect, useRef, useId, type ReactNode, type RefObject } from 'react';
import ModalCloseButton from './ModalCloseButton';
import './ActionModal.css';

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  icon: ReactNode;
  accent?: 'poultry' | 'water' | 'planning' | 'danger' | 'warning' | 'success';
  size?: 'compact' | 'standard' | 'wide';
  onClose: () => void;
  saving?: boolean;
  children: ReactNode;
  outside?: boolean;
  panelRef?: RefObject<HTMLDivElement | null>;
  onSave?: () => void;
  label?: string;
};
export function ModalActions({
  saving,
  onCancel,
  onSave,
  label = 'Enregistrer',
}: {
  saving: boolean;
  onCancel: () => void;
  onSave: () => void;
  label?: string;
}) {
  const pending = useRef(false);
  async function save() {
    if (pending.current || saving) return;
    pending.current = true;
    try {
      await onSave();
    } finally {
      pending.current = false;
    }
  }
  return (
    <footer className="poultry-modal-actions">
      <button type="button" className="poultry-modal-secondary" onClick={onCancel} disabled={saving}>
        Annuler
      </button>
      <button type="button" className="poultry-modal-primary" onClick={save} disabled={saving}>
        {saving ? 'Enregistrement…' : label}
      </button>
    </footer>
  );
}
export default function ActionModal({
  title,
  subtitle,
  icon,
  accent = 'poultry',
  size = 'standard',
  onClose,
  saving = false,
  children,
  outside,
  panelRef,
  onSave,
  label,
}: Props) {
  const id = useId();
  const closing = useRef(false);
  function close() {
    const panel = ref.current;
    if (!panel || saving || closing.current) return;
    if (!panel.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      onClose();
      return;
    }
    closing.current = true;
    panel.inert = true;
    const animation = panel.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(4px)' }], {
      duration: 100,
      fill: 'forwards',
    });
    animation.onfinish = () => {
      if (panel.isConnected) onClose();
    };
  }
  const local = useRef<HTMLDivElement>(null);
  const ref = panelRef ?? local;
  useLayoutEffect(() => {
    const backdrop = ref.current?.parentElement;
    const viewport = window.visualViewport;
    if (!viewport || !backdrop) return;
    const position = () => {
      backdrop.style.height = viewport.height + 'px';
      backdrop.style.top = viewport.offsetTop + 'px';
    };
    position();
    viewport.addEventListener('resize', position);
    viewport.addEventListener('scroll', position);
    return () => {
      viewport.removeEventListener('resize', position);
      viewport.removeEventListener('scroll', position);
    };
  }, [ref]);
  return (
    <div
      className="poultry-modal-backdrop action-overlay"
      onClick={(e) => {
        if (outside && !saving && e.target === e.currentTarget) close();
      }}
    >
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        aria-busy={saving}
        className="poultry-modal action-window"
        data-accent={accent}
        data-size={size}
      >
        <header className="poultry-modal-header">
          <span aria-hidden="true" className="poultry-modal-icon">
            {icon}
          </span>
          <div>
            <h2 id={id}>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          <ModalCloseButton onClick={close} disabled={saving} />
        </header>
        {children}
        {onSave && <ModalActions saving={saving} onSave={onSave} onCancel={close} label={label} />}
      </div>
    </div>
  );
}
