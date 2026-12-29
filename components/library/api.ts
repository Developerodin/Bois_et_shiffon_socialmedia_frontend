import { request } from "@/components/settings/api";
import { dayGroup } from "@/components/shell/notification-item";
import { formatter } from "@/lib/zoned-time";
import { MEDIA_MAX_BYTES, normalizeHex, type BrandAssetsView, type BrandDetailsEdit, type LibraryPhoto, type libraryPhotos } from "@/shared";

const enc = encodeURIComponent;
const base = (w: string, b: string) => `/api/v1/workspaces/${enc(w)}/brands/${enc(b)}`;

export const brandLookUrl = (w: string, b: string) => `${base(w, b)}/assets`;
export const mediaUrl = (w: string, b: string) => `${base(w, b)}/media`;

/** An upload's name on screen: its file's, without the extension. The server cleans and cuts it. */
export const fileTitle = (file: File) => file.name.replace(/\.[^.]*$/, "").trim();
/** What a photo is called on screen. Never send this on: a post, and the AI that writes it, know an upload by its `title`. */
export const shownTitle = (p: Pick<LibraryPhoto, "title" | "name">) => p.name || p.title;

export const libraryApi = {
  edit: (w: string, b: string, edit: BrandDetailsEdit) =>
    request<BrandAssetsView>(brandLookUrl(w, b), { method: "PATCH", body: JSON.stringify(edit) }),
  upload: (w: string, b: string, file: File, onUpload?: (percent: number) => void) => {
    const body = new FormData();
    body.append("file", file);
    body.append("library", "1");
    body.append("title", "Photo");
    body.append("name", fileTitle(file));
    // `reused`: this very file was on the list already, and `key` is that photo (an older server never says so).
    return request<{ key: string; previewUrl: string; reused?: boolean }>(mediaUrl(w, b), { method: "POST", body, headers: {}, timeoutMs: 60_000, onUpload });
  },
};

export const MAX_PER_PICK = 10;

/** The files worth sending (JPG or PNG, up to the size limit, the first ten or the first `room`) and a message for each one left out. */
export function pickUploads(files: readonly File[], room = MAX_PER_PICK): { files: File[]; errors: string[] } {
  const errors: string[] = [];
  const good: File[] = [];
  for (const f of files) {
    if (f.type !== "image/jpeg" && f.type !== "image/png") errors.push(`${f.name} isn't a JPG or PNG.`);
    else if (f.size > MEDIA_MAX_BYTES) errors.push(`${f.name} is over 4 MB. Images can be up to 4 MB.`);
    else good.push(f);
  }
  if (room < MAX_PER_PICK && good.length > room) errors.push(room === 1 ? `Only 1 more fits; only the first of your ${good.length} files is being uploaded.` : `Only ${room} more fit; only the first ${room} of your ${good.length} files are being uploaded.`);
  else if (good.length > MAX_PER_PICK) errors.push(`Up to ${MAX_PER_PICK} photos at a time; the first ${MAX_PER_PICK} are being added.`);
  return { files: good.slice(0, Math.min(room, MAX_PER_PICK)), errors };
}

/** Which tab opens first: the uploads when the chosen photo is one, or when the website gave none. */
export function initialSource(lib: ReturnType<typeof libraryPhotos>, selectedKey?: string): "website" | "uploads" {
  if (selectedKey && lib.uploads.some((p) => p.key === selectedKey)) return "uploads";
  return lib.website.length === 0 && lib.uploads.length > 0 ? "uploads" : "website";
}

/** The photos with `extra` first when the list doesn't hold its key yet (an upload the library hasn't read back). */
export function withFallback(photos: LibraryPhoto[], extra: LibraryPhoto | null): LibraryPhoto[] {
  return extra && !photos.some((p) => p.key === extra.key) ? [extra, ...photos] : photos;
}

/** Ticked photos that left the list while the picker was open. */
export const lostStatus = (n: number) => (!n ? "" : n === 1 ? "1 selected picture left your uploads and was unselected." : `${n} selected pictures left your uploads and were unselected.`);

/** The photos by the day they were added in `zone`, newest first: "Today", "Yesterday", "25 December". "Earlier", last, holds those without a readable date. */
export function byDayAdded(photos: readonly LibraryPhoto[], now: Date, zone: string): { day: string; photos: LibraryPhoto[] }[] {
  const at = (p: LibraryPhoto) => Date.parse(p.addedAt ?? "") || 0;
  const days = new Map<string, LibraryPhoto[]>();
  for (const p of [...photos].sort((a, b) => at(b) - at(a))) {
    const group = at(p) ? dayGroup(p.addedAt!, now, zone) : "Earlier";
    const day = group === "Earlier" && at(p) ? formatter("en-GB", { timeZone: zone, day: "numeric", month: "long" }).format(at(p)) : group;
    days.set(day, [...(days.get(day) ?? []), p]);
  }
  return [...days].map(([day, list]) => ({ day, photos: list }));
}

/** The palette after setting slot `index` to `hex` (appending for "new"), or dropping it when `hex` is null. */
export function paletteAfter(colors: readonly string[], index: number | "new", hex: string | null): string[] {
  if (index === "new") return hex === null ? [...colors] : [...colors, hex];
  return hex === null ? colors.filter((_, i) => i !== index) : colors.map((c, i) => (i === index ? hex : c));
}

/** What is wrong with the hex code typed for slot `index`, or null when it is fine. */
export function colorHint(text: string, colors: readonly string[], index: number | "new"): string | null {
  const hex = normalizeHex(text);
  if (!hex) return "Use a hex code like #7C6754";
  return colors.some((c, i) => i !== index && normalizeHex(c) === hex) ? "That colour is already in the palette" : null;
}

export const photoCount = (n: number) => (n === 1 ? "1 photo" : `${n} photos`);
export const pictureCount = (n: number) => (n === 1 ? "1 picture" : `${n} pictures`);
/** After uploading: what `added` says of the new photos, and how many were on the list already. */
export const uploadedStatus = (added: (n: number) => string, fresh: number, reused: number) =>
  [fresh ? added(fresh) : "", !reused ? "" : fresh ? `${reused} already in your uploads.` : "Already in your uploads."].filter(Boolean).join(" ");
