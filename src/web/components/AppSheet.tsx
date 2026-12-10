import type { ReactNode } from "react";
import { IconX } from "./Icons";

interface Props {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
}

/**
 * Natives Bottom-Sheet (Mobil) / Slide-Over Drawer (Desktop) für Event-Auswahl & Einstellungen,
 * damit die Hauptansicht komplett frei von Dropdown-Wänden bleibt.
 */
export function AppSheet({ open, title, subtitle, onClose, children }: Props) {
  if (!open) return null;

  return (
    <div className="sheet-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="sheet-panel" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" />
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title">{title}</h2>
            {subtitle && <div className="sheet-sub">{subtitle}</div>}
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Schließen">
            <IconX size={16} />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}
