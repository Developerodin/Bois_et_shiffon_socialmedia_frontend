const regions = new Map<string, Intl.DisplayNames | null>();
const regionNames = (locale?: string) => {
  const key = locale ?? "";
  if (!regions.has(key)) {
    let names: Intl.DisplayNames | null = null;
    try {
      names = new Intl.DisplayNames(locale, { type: "region" });
    } catch {
      // A browser without DisplayNames: the code stands in.
    }
    regions.set(key, names);
  }
  return regions.get(key)!;
};

/**
 * A region's name ("FR" → "France"); the code itself when the browser can't name it. `locale`: the reader's language
 * by default (the analytics pages); Settings → Time & scheduling passes "en", as its labels are English.
 */
export function countryName(code: string, locale?: string): string {
  try {
    return regionNames(locale)?.of(code) ?? code;
  } catch {
    return code;
  }
}
