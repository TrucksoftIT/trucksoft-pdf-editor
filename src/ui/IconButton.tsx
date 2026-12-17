import { forwardRef, useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

const LONG_PRESS_MS = 500;
const TIP_SHOWN_MS = 1500;

interface Props extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'children'> {
  // The accessible name; also the tooltip unless `tip` says more (e.g. a shortcut).
  label: string;
  tip?: string;
  icon: LucideIcon;
  // Shown as "on" without claiming aria-pressed (group buttons open a tray, they are not toggles).
  active?: boolean;
  // Extra decoration inside the button, e.g. the current pen colour.
  children?: ReactNode;
  wrapClassName?: string;
}

// A round icon button with a name tooltip. The tooltip is a sibling of the button, not inside it:
// a button's content is presentational, so a role="tooltip" in there would vanish from the a11y tree.
// Mouse: shows on hover. Keyboard: shows on focus. Touch: shows on a long press, which then does not
// also trigger the button, so a driver can check what a tool is before using it.
export const IconButton = forwardRef<HTMLButtonElement, Props>(function IconButton(
  { label, tip, icon: Icon, active, children, className, wrapClassName, onClick, onPointerDown, onPointerUp, onPointerCancel, onPointerLeave, onContextMenu, onKeyDown, onBlur, ...rest },
  ref,
) {
  const id = useId();
  const [pressTip, setPressTip] = useState(false);
  // Escape hides a hover/focus tooltip until the pointer or focus moves on (WCAG 1.4.13).
  const [dismissed, setDismissed] = useState(false);
  const pressTimer = useRef<ReturnType<typeof setTimeout>>();
  const hideTimer = useRef<ReturnType<typeof setTimeout>>();
  const pressing = useRef(false);
  const longPressed = useRef(false);

  useEffect(
    () => () => {
      clearTimeout(pressTimer.current);
      clearTimeout(hideTimer.current);
    },
    [],
  );

  const showPressTip = () => {
    longPressed.current = true;
    setPressTip(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setPressTip(false), TIP_SHOWN_MS);
  };
  const endPress = () => {
    pressing.current = false;
    clearTimeout(pressTimer.current);
  };

  return (
    <span
      className={'tipwrap' + (pressTip ? ' tip-show' : '') + (dismissed ? ' tip-off' : '') + (wrapClassName ? ` ${wrapClassName}` : '')}
      onMouseLeave={() => setDismissed(false)}
    >
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-describedby={id}
        className={'ib' + (active ? ' on' : '') + (className ? ` ${className}` : '')}
        onPointerDown={(e) => {
          // A fresh press: a long press whose click never came must not swallow this tap.
          longPressed.current = false;
          if (e.pointerType !== 'mouse') {
            pressing.current = true;
            clearTimeout(pressTimer.current);
            pressTimer.current = setTimeout(showPressTip, LONG_PRESS_MS);
          }
          onPointerDown?.(e);
        }}
        onPointerUp={(e) => {
          endPress();
          onPointerUp?.(e);
        }}
        onPointerCancel={(e) => {
          endPress();
          onPointerCancel?.(e);
        }}
        onPointerLeave={(e) => {
          endPress();
          onPointerLeave?.(e);
        }}
        onContextMenu={(e) => {
          // Android raises the context menu on a long press; the press is ours, so show the name instead.
          if (pressing.current || longPressed.current) {
            e.preventDefault();
            if (!longPressed.current) showPressTip();
          }
          onContextMenu?.(e);
        }}
        onClick={(e) => {
          if (longPressed.current) {
            longPressed.current = false;
            e.preventDefault();
            return;
          }
          onClick?.(e);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setDismissed(true);
          onKeyDown?.(e);
        }}
        onBlur={(e) => {
          setDismissed(false);
          onBlur?.(e);
        }}
        {...rest}
      >
        <Icon aria-hidden="true" focusable="false" size={20} strokeWidth={1.75} />
        {children}
      </button>
      <span className="tip" role="tooltip" id={id}>
        {tip ?? label}
      </span>
    </span>
  );
});
