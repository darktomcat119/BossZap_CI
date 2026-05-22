"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";

/**
 * Avatar bubble for a CRM client row. Renders the uploaded photo when
 * present; falls back to deterministic colored initials (color derived
 * from a hash of the name) — same pattern as Notion / Linear / Slack.
 *
 * The photo URL is a freshly signed S3 GET URL (signed server-side
 * before responding to the API). If the URL has expired (very rare,
 * 7-day cap) or the image fails to load, `onError` flips us back to
 * the colored-letter fallback so the row never breaks.
 */

type Size = "sm" | "md" | "lg";

const SIZE_CLASSES: Record<Size, { box: string; text: string }> = {
  sm: { box: "h-8 w-8", text: "text-xs" },
  md: { box: "h-10 w-10", text: "text-sm" },
  lg: { box: "h-12 w-12", text: "text-base" },
};

// 8 muted, saturated-enough-to-tell-apart background pairs.
// Each pair is { bg, text } so the letters stay legible (WCAG AA on
// the bg color). Hash → modulo picks one, so every client always
// gets the same color on every render.
const COLOR_POOL: Array<{ bg: string; text: string }> = [
  { bg: "bg-emerald-500", text: "text-white" },
  { bg: "bg-amber-500", text: "text-white" },
  { bg: "bg-rose-500", text: "text-white" },
  { bg: "bg-sky-500", text: "text-white" },
  { bg: "bg-violet-500", text: "text-white" },
  { bg: "bg-teal-500", text: "text-white" },
  { bg: "bg-fuchsia-500", text: "text-white" },
  { bg: "bg-slate-600", text: "text-white" },
];

function hashString(s: string): number {
  // djb2 — fast, no deps, well-distributed enough for our 8-bucket use.
  let h = 5381;
  for (let i = 0; i < s.length; i++) {
    h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
  // First letter of first word + first letter of last word — handles
  // both "Maria Oliveira" → "MO" and "Mega Print LTDA" → "ML".
  return (
    parts[0].charAt(0).toUpperCase() +
    parts[parts.length - 1].charAt(0).toUpperCase()
  );
}

export function ClientAvatar({
  name,
  photoUrl,
  size = "md",
  className,
}: {
  name: string;
  photoUrl?: string | null;
  size?: Size;
  className?: string;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = photoUrl && !photoFailed;
  const { box, text } = SIZE_CLASSES[size];
  const color = COLOR_POOL[hashString(name) % COLOR_POOL.length];
  const initials = initialsOf(name);

  return (
    <div
      className={cn(
        "shrink-0 overflow-hidden rounded-full",
        box,
        !showPhoto && color.bg,
        className,
      )}
      aria-label={name}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl as string}
          alt={name}
          onError={() => setPhotoFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className={cn(
            "flex h-full w-full items-center justify-center font-semibold",
            text,
            color.text,
          )}
        >
          {initials}
        </div>
      )}
    </div>
  );
}
