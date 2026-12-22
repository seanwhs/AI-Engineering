import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export const BASE = import.meta.env.BASE_URL || "/";

/** Resolve a public asset path against the deploy base. */
export function withBase(p: string): string {
  if (/^https?:\/\//.test(p)) return p;
  const clean = p.startsWith("/") ? p.slice(1) : p;
  return `${BASE}${clean}`.replace(/\/{2,}/g, "/");
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "-";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export function formatDate(iso?: string): string {
  if (!iso) return "-";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}
