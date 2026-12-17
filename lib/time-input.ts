/**
 * The app's 24-hour time field: a text input, not type=time, because a native time input follows the computer's
 * 12/24-hour setting and the app is 24-hour. Used by the post date field, the campaign dialog and Settings → Time &
 * scheduling.
 */
export const TIME_INPUT_PROPS = { type: "text", inputMode: "numeric", placeholder: "HH:mm", maxLength: 5 } as const;

/** The pattern a form checks a 24-hour "HH:mm" against (the campaign dialog's native validation). */
export const TIME_PATTERN = "([01][0-9]|2[0-3]):[0-5][0-9]";

/** "HH:mm" (24-hour) for a typed time ("9:05" and "0905" too; "23" is 23:00), or null when it isn't one. */
export function typedTime(text: string): string | null {
  const m = /^([01]?\d|2[0-3])(?::?([0-5]\d))?$/.exec(text.trim());
  return m ? `${m[1]!.padStart(2, "0")}:${m[2] ?? "00"}` : null;
}
