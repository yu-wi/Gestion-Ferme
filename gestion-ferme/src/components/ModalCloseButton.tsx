import { useLayoutEffect, useRef } from 'react';
import useBodyScrollLock from './useBodyScrollLock';
import './ActionModal.css';

const stack: HTMLElement[] = [];
export default function ModalCloseButton({
  onClick,
  disabled = false,
}: {
  onClick: () => void;
  disabled?: boolean;
}) {
  useBodyScrollLock(true);
  const ref = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    const close = ref.current;
    const panel = close?.closest<HTMLElement>('.poultry-modal');
    if (!panel || !close) return;
    const previous = document.activeElement as HTMLElement | null;
    stack.push(panel);
    if (!panel.hasAttribute('role')) {
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
      panel.setAttribute('aria-label', panel.querySelector('h2')?.textContent || 'Fenêtre');
    }
    const focusables = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:enabled,input:enabled,select:enabled,textarea:enabled,a[href],summary,[tabindex="0"]',
        ),
      ).filter((el) => el.tabIndex >= 0 && el.getClientRects().length);
    const keydown = (e: KeyboardEvent) => {
      if (stack.at(-1) !== panel || e.defaultPrevented) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        close.click();
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (!items.length) {
        e.preventDefault();
        return;
      }
      if (
        !items.includes(document.activeElement as HTMLElement) ||
        document.activeElement === (e.shiftKey ? items[0] : items.at(-1))
      ) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0])?.focus();
      }
    };
    document.addEventListener('keydown', keydown);
    const frame = requestAnimationFrame(() => {
      if (stack.at(-1) === panel && !panel.contains(document.activeElement))
        (focusables().find((el) => el !== close) ?? close).focus({ preventScroll: true });
    });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('keydown', keydown);
      const top = stack.at(-1) === panel;
      stack.splice(stack.lastIndexOf(panel), 1);
      if (top && previous?.isConnected) previous.focus({ preventScroll: true });
    };
  }, []);
  return (
    <button
      ref={ref}
      type="button"
      className="action-close"
      aria-label="Fermer"
      title="Fermer"
      disabled={disabled}
      onClick={onClick}
    >
      <svg
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M6 6l12 12M6 18L18 6" />
      </svg>
    </button>
  );
}
