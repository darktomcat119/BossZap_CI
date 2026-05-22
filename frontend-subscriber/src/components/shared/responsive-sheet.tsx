"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Bottom-sheet on mobile, centered dialog on desktop — same component,
 * same API. Switches purely via Tailwind breakpoints so server-render
 * matches client-render and we don't pay the JS cost of a window-size
 * listener.
 *
 * Mobile behaviour:
 *   • Slides up from bottom
 *   • Rounded top corners only
 *   • Grab handle for visual affordance
 *   • Respects safe-area-inset-bottom (iOS home indicator)
 *   • Max height ~92vh — content scrolls within
 *
 * Desktop behaviour (md+):
 *   • Centered card with full rounded corners
 *   • Capped max-width (configurable)
 *
 * Used by every form/confirmation dialog in the subscriber app to make
 * the mobile experience feel native instead of a shrunk desktop modal.
 * (Janete's May 21 feedback: "currently the mobile ui/ux is too poor
 * now ... just web ui".)
 */

type Props = {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  icon?: React.ReactNode;
  /** Tailwind max-width class for desktop. Default `max-w-lg`. */
  maxWidth?: string;
  /**
   * Tap-on-overlay closes by default. Pass false during async submits
   * so the user can't dismiss mid-save and orphan their work.
   */
  dismissable?: boolean;
  children: React.ReactNode;
  footer?: React.ReactNode;
};

export function ResponsiveSheet({
  open,
  onClose,
  title,
  icon,
  maxWidth = "max-w-lg",
  dismissable = true,
  children,
  footer,
}: Props) {
  // ESC closes
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && dismissable) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose, dismissable]);

  // Lock body scroll while open so the sheet content can scroll
  // independently and the page underneath stays put.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // One-tick mount toggle so the entrance transform animates from the
  // "off-screen" starting state into the rest. Avoids a heavyweight
  // animation library — pure CSS transition on transform/opacity.
  const [entered, setEntered] = useState(false);
  useEffect(() => {
    if (!open) {
      setEntered(false);
      return;
    }
    const id = window.requestAnimationFrame(() => setEntered(true));
    return () => window.cancelAnimationFrame(id);
  }, [open]);

  if (!open) return null;
  if (typeof window === "undefined") return null;

  return createPortal(
    <>
      {/* Overlay */}
      <div
        className={cn(
          "fixed inset-0 z-40 bg-black/50 transition-opacity duration-200",
          entered ? "opacity-100" : "opacity-0",
        )}
        onClick={dismissable ? onClose : undefined}
        aria-hidden="true"
      />

      {/* Sheet / Dialog container.
          Mobile: pinned to bottom, full width, slides up.
          Desktop (md+): centered, max-width, fade-in. */}
      <div
        className={cn(
          "fixed z-50",
          // Mobile bottom sheet
          "inset-x-0 bottom-0",
          // Desktop centered
          "md:inset-0 md:flex md:items-center md:justify-center md:p-4",
        )}
        role="dialog"
        aria-modal="true"
      >
        <div
          className={cn(
            "flex w-full flex-col bg-surface shadow-2xl",
            // Mobile: rounded top only, max ~92vh
            "rounded-t-2xl",
            // Desktop: full rounded, centered, capped width
            "md:rounded-2xl md:border md:border-border",
            maxWidth,
            "md:mx-auto",
            // Entrance: slide up on mobile, fade in on desktop.
            "transform transition-all duration-300 ease-out",
            entered
              ? "translate-y-0 opacity-100"
              : "translate-y-full opacity-0 md:translate-y-2",
          )}
          style={{
            maxHeight: "92vh",
            paddingBottom: "env(safe-area-inset-bottom)",
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Mobile grab handle — visual cue that this slides */}
          <div className="flex justify-center pt-2 md:hidden">
            <span className="h-1 w-10 rounded-full bg-border" />
          </div>

          {/* Header (optional) */}
          {(title || icon) && (
            <div className="flex items-center justify-between border-b border-border/60 px-5 py-4 md:py-3.5">
              <div className="flex min-w-0 items-center gap-2">
                {icon}
                {title && (
                  <h2 className="truncate text-base font-semibold text-text-primary">
                    {title}
                  </h2>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                disabled={!dismissable}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-text-secondary transition-colors hover:bg-background disabled:opacity-40"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          )}

          {/* Body — scrolls when content overflows */}
          <div className="flex-1 overflow-y-auto overscroll-contain">
            {children}
          </div>

          {/* Sticky footer (optional, e.g. Submit/Cancel) */}
          {footer && (
            <div className="border-t border-border/60 bg-surface px-5 py-3">
              {footer}
            </div>
          )}
        </div>
      </div>
    </>,
    document.body,
  );
}
