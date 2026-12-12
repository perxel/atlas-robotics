/**
 * `ui.validate` for every Tina `image` field: the value must be a real
 * `/uploads/<file>` path (or empty, for optional fields).
 *
 * Why (Comtest landing, 2026-12): Tina Cloud rewrites any image value that
 * isn't a real upload path on save, e.g. `story-1` became
 * `/uploads/__staging/<branch>/__filestory-1`, which 404s on the live site.
 * A `__staging` path in content always means a save went wrong.
 *
 * In the admin on Tina Cloud the form holds the media URL
 * (`https://assets.tina.io/<client id>/[__staging/<branch>/__file/]<file>`),
 * which Tina maps back to `/uploads/<file>` on save, so that form is mapped
 * back here before checking. Locally the form holds `/uploads/<file>`.
 *
 * No imports on purpose: Tina's admin bundle loads this file.
 */
const CLOUD_MEDIA_RE = /^https:\/\/assets\.tina\.io\/[^/]+\/(?:__staging\/[^/]+\/__file\/)?([^?#]+)$/;

export function validateMediaPath(value: unknown): string | undefined {
  if (typeof value !== "string" || value === "") return undefined;
  const cloud = CLOUD_MEDIA_RE.exec(value);
  const path = cloud ? `/uploads/${cloud[1]}` : value;
  if (!path.startsWith("/uploads/") || path.includes("/__staging/")) {
    return "Choose the file again from the media manager (the value must be an uploaded file).";
  }
  return undefined;
}
