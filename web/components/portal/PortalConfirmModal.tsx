"use client";

import React, { useEffect } from "react";
import { CtIco } from "./CtIco";

export interface PortalConfirmModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  targetLabel?: string;
  targetIcon?: string;
  points?: string[];
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function PortalConfirmModal({
  open,
  title,
  subtitle,
  targetLabel,
  targetIcon = "i-trash",
  points = [],
  confirmLabel = "Delete",
  cancelLabel = "Cancel",
  busy = false,
  onConfirm,
  onCancel,
}: PortalConfirmModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busy) onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="es-modal-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portalConfirmTitle"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel();
      }}
    >
      <div className="es-modal">
        <div className="es-modal__head">
          <div className="es-modal__title-wrap">
            <div className="es-modal__ico">
              <CtIco name={targetIcon} className="ct-ico--sm" />
            </div>
            <div>
              <h3 id="portalConfirmTitle">{title}</h3>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          <button
            type="button"
            className="es-modal__close"
            onClick={onCancel}
            disabled={busy}
            aria-label="Close"
          >
            <CtIco name="i-close" className="ct-ico--sm" />
          </button>
        </div>

        <div className="es-modal__body">
          {targetLabel && (
            <div className="es-modal__target">
              <CtIco name="i-folder" className="ct-ico--sm" />
              <span>{targetLabel}</span>
            </div>
          )}
          {points.length > 0 && (
            <ul className="es-modal__points">
              {points.map((pt, idx) => (
                <li key={idx}>
                  <CtIco name="i-alert" className="ct-ico--xs" />
                  <span>{pt}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="es-modal__foot">
          <button type="button" className="es-btn es-btn--secondary" onClick={onCancel} disabled={busy}>
            {cancelLabel}
          </button>
          <button type="button" className="es-btn es-btn--primary" onClick={onConfirm} disabled={busy}>
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
