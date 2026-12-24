import { addDays, dayStart, formatter, instantOf, wallIn, zoneDay } from "@/lib/zoned-time";

/** A grid date (a local Date made by monthGrid) as YYYY-MM-DD: the calendar's day key. A post's instant goes through zoneDay. */
export const dayKey = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * The days of a month's grid, in weeks starting Monday: the Monday on or before the 1st through the Sunday on or after
 * the last day (4 to 6 weeks). Built with local dates (new Date(y, m, d)), so a DST change never shifts a day.
 */
export function monthGrid(year: number, month: number): Date[] {
  const lead = (new Date(year, month, 1).getDay() + 6) % 7;
  const last = new Date(year, month + 1, 0).getDate();
  const weeks = Math.ceil((lead + last) / 7);
  return Array.from({ length: weeks * 7 }, (_, n) => new Date(year, month, 1 - lead + n));
}

/**
 * The grid's dates as the content list's ?from&to: the first day's start to the start of the day after the last, in
 * `zone` (the brand's), so a post shows on the day it falls on there.
 */
export function gridRange(grid: Date[], zone: string): { from: string; to: string } {
  const last = grid[grid.length - 1];
  const next = new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1);
  return { from: dayStart(dayKey(grid[0]), zone).toISOString(), to: dayStart(dayKey(next), zone).toISOString() };
}

/** The month (y, m from 0) `now` falls in, in `zone`: the calendar's Today. */
export function zoneMonth(now: Date, zone: string): { y: number; m: number } {
  const [y, m] = zoneDay(now, zone).split("-").map(Number) as [number, number];
  return { y, m: m - 1 };
}

/**
 * Items by day key, in their order; undated ones under "unscheduled". Posts key on the day their `scheduledFor` falls on
 * in `zone` (the brand's); pass `keyOf` for anything else (a task's due day is already a YYYY-MM-DD key, never
 * put through a Date).
 */
export function groupByDay<T extends { scheduledFor: string | null }>(items: T[], zone: string): Map<string, T[]>;
export function groupByDay<T>(items: T[], keyOf: (i: T) => string | null): Map<string, T[]>;
export function groupByDay<T>(items: T[], by: string | ((i: T) => string | null)): Map<string, T[]> {
  const zone = typeof by === "string" ? by : "UTC";
  const key = typeof by === "function" ? by : (i: T) => {
    const at = (i as { scheduledFor: string | null }).scheduledFor;
    return at ? zoneDay(new Date(at), zone) : null;
  };
  const groups = new Map<string, T[]>();
  for (const i of items) {
    const k = key(i) ?? "unscheduled";
    groups.set(k, [...(groups.get(k) ?? []), i]);
  }
  return groups;
}

/** What a calendar counts, singular and plural ("post", "posts"). */
export type Noun = readonly [one: string, many: string];
export const POST_NOUN: Noun = ["post", "posts"];
/** "1 post", "3 posts". */
export const itemCount = (n: number, noun: Noun = POST_NOUN) => `${n} ${n === 1 ? noun[0] : noun[1]}`;

/** Where an arrow key moves focus in a 7-wide day grid of `length` cells: the new index, or null at an edge or for another key. */
export function gridStep(i: number, key: string, length: number): number | null {
  const by = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 : key === "ArrowUp" ? -7 : key === "ArrowDown" ? 7 : 0;
  return by && i + by >= 0 && i + by < length ? i + by : null;
}

/** A day popover's left edge: under its cell, moved left as needed to stay inside the container, never past its left edge. */
export const popoverLeft = (cellLeft: number, width: number, containerWidth: number) => Math.max(0, Math.min(cellLeft, containerWidth - width));

/** A compact 24-hour time ("14:30") in `zone` for a month cell, or null at midnight there (a date with no time). */
export function shortTime(iso: string, zone: string): string | null {
  const at = new Date(iso);
  return wallIn(at, zone).endsWith("T00:00") ? null : formatter(undefined, { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
}

/**
 * How a month cell fits its posts: all of them when there are `max` or fewer, else `max - 1` and a "+N more" line, so a
 * busy day takes no more lines than a full one. `max` comes from cardsThatFit, so a taller cell shows more posts.
 */
export function cellFit(count: number, max: number): { shown: number; more: number } {
  return count <= max ? { shown: count, more: 0 } : { shown: max - 1, more: count - (max - 1) };
}

/**
 * A wide month's day cell, in px, as MonthView draws it: 28 px of frame (a 1 px border top and bottom, 4 px padding
 * on top and 2 px below, the 20 px date) and then the post cards, each with 2 px above it. Change these with the classes
 * on the cell and on PostCard, or the cards will overrun the cell or leave a line empty.
 */
export const CELL_FRAME = 28;
/** A compact one-line card (20 px, the channel icon and the title) and the 2 px above it: the form a short cell uses. */
export const CARD_STEP = 22;
/** The roomier one-line card (28 px) and the 2 px above it, once a cell holds two of them. */
export const LINE_STEP = 30;
/**
 * The shortest a wide month's week row may be (px): two lines of compact cards. A short window keeps this height and the
 * page scrolls under the calendar instead of squeezing the days (1280 x 720 with a six-week month is about at the edge).
 */
export const CELL_FLOOR = CELL_FRAME + 2 * CARD_STEP;

/** How many lines of compact cards (cards, or cards and "+N more") a day cell of this height holds: at least one. */
export function cardsThatFit(cellHeight: number): number {
  return Math.max(1, Math.floor((cellHeight - CELL_FRAME) / CARD_STEP));
}

/**
 * A two-line post card (the channel's icon and the time above, a one-line title below), in px: 34 tall plus the 2 px
 * gap above it. Change it with PostCard's stacked classes.
 */
export const STACKED_STEP = 36;
/** The same card with room for a title of two lines: at most 50 px tall (a shorter title leaves it shorter) plus the gap. */
export const STACKED_TWO_STEP = 52;
/** The narrowest day cell (px) that gets two-line cards; narrower, the one-line card (channel icon and title) reads better. */
export const STACKED_FROM = 96;

/**
 * How a post card is drawn: "stacked2" (icon and time, then a title of up to two lines), "stacked" (the same with a
 * one-line title), "line" (one 28 px line) or "compact" (one 20 px line, for the shortest cells).
 */
export type CardForm = "stacked2" | "stacked" | "line" | "compact";

/**
 * How a wide month's day cell of this size shows its `count` posts. On a cell at least STACKED_FROM wide where every post
 * fits as a two-line card, the two-line card (with a two-line title when those fit too). Else one-line cards and
 * "+N more" as cellFit says: the 28 px line once the cell holds two of them, else the 20 px compact line, so a short
 * cell still shows two lines (a card and "+N more" at the least).
 */
export function dayCards(count: number, cellHeight: number, cellWidth: number): { form: CardForm; shown: number; more: number } {
  const room = cellHeight - CELL_FRAME;
  if (cellWidth >= STACKED_FROM && count * STACKED_TWO_STEP <= room) return { form: "stacked2", shown: count, more: 0 };
  if (cellWidth >= STACKED_FROM && count * STACKED_STEP <= room) return { form: "stacked", shown: count, more: 0 };
  const lines = Math.floor(room / LINE_STEP);
  if (lines >= 2) return { form: "line", ...cellFit(count, lines) };
  return { form: "compact", ...cellFit(count, cardsThatFit(cellHeight)) };
}

/** The step (px) one card of this form takes in a cell, its gap included. */
export const CARD_FORM_STEP: Record<CardForm, number> = { stacked2: STACKED_TWO_STEP, stacked: STACKED_STEP, line: LINE_STEP, compact: CARD_STEP };

/**
 * Whether a day popover opens below its cell or above it, and how tall it may be. It goes below when it fits there in
 * full or when there is at least as much room below as above, else above; either way it is capped to the room on that
 * side (less an 8 px margin) so the scrolling page around the calendar never clips it, down to a 120 px minimum.
 */
export function popoverSide(spaceBelow: number, spaceAbove: number, want: number): { side: "below" | "above"; maxHeight: number } {
  const side = spaceBelow >= want || spaceBelow >= spaceAbove ? "below" : "above";
  return { side, maxHeight: Math.max(120, Math.min(want, (side === "below" ? spaceBelow : spaceAbove) - 8)) };
}

/**
 * The narrowest the main area may get beside a post's peek (px) before the peek goes over the calendar instead
 * (peekInset's `minWidth` on /calendar). The owner's "readable" (2026-12-07): the card at least AGENDA_BELOW wide, so the
 * month keeps its wide grid, day columns of 80 px or more, week rows of CELL_FLOOR or more, the toolbar on two rows. The
 * main area's padding (25 px each side) leaves the card 670 px here: measured 2026-12-08 at 1440 x 900 with a 488 px peek
 * (exactly this much room), days 88 px, rows 109 px, two toolbar rows. With the default 560 px peek at 1440 the main area
 * keeps only 648 px (a 598 px card, under AGENDA_BELOW: the phone month), so the peek goes over the calendar there;
 * from about 1512 px (the window less the 232 px sidebar and the peek, at least this much; measured: over at 1500,
 * beside at 1520) it sits beside it.
 */
export const CALENDAR_BESIDE_MIN = 720;

/**
 * How far (px) the calendar's right edge moves in while a post's side peek is open, so the peek sits beside the calendar
 * instead of over it: the part of the main area (left to right edge, in window px) the peek covers from `peekLeft`. None
 * when that would leave the calendar under `minWidth` (a phone or tablet, where the peek is the whole width and covers it).
 */
export function peekInset(mainLeft: number, mainRight: number, peekLeft: number, minWidth = 360): number {
  const inset = Math.max(0, mainRight - peekLeft);
  return mainRight - inset - mainLeft >= minWidth ? inset : 0;
}

/**
 * A month cell's accessible name: the day, its item count and each item's time, title and status, since the chips show
 * titles cut short and colour the status. `noun`: what is counted (posts by default).
 */
export function dayCellLabel(day: string, posts: { title: string; time: string | null; status: string }[], noun: Noun = POST_NOUN): string {
  const count = itemCount(posts.length, noun);
  if (!posts.length) return `${day}, ${count}`;
  return `${day}, ${count}: ${posts.map((p) => `${p.time ? `${p.time} ` : ""}${p.title} (${p.status})`).join("; ")}`;
}

/**
 * Under this width (px) the month is a grid of day numbers with status dots, and a tapped day lists its posts below the
 * grid instead of in a popover. The month view's `@min-[640px]/month` classes use the same number.
 */
export const AGENDA_BELOW = 640;

/** The hour (in the calendar's zone) a post started from a calendar day is first set for. */
export const NEW_POST_HOUR = 10;

/**
 * The datetime-local value ("2026-11-30T10:00", a wall time in `zone`, the brand's) New post starts at
 * when opened from day `day` (YYYY-MM-DD in that zone): that day at NEW_POST_HOUR, or today's next whole hour once that
 * hour has gone (skipping an hour the zone's clock change leaves out); null for a day that is over (the server refuses a
 * past date, so a past day's New post starts undated).
 */
export function newPostTime(day: string, now: Date, zone: string): string | null {
  const today = zoneDay(now, zone);
  if (day < today) return null;
  const hour = Number(wallIn(now, zone).slice(11, 13));
  for (let h = day === today ? Math.max(NEW_POST_HOUR, hour + 1) : NEW_POST_HOUR; h < 24; h++) {
    const wall = `${day}T${String(h).padStart(2, "0")}:00`;
    const at = instantOf(wall, zone);
    if (at && at.getTime() > now.getTime()) return wall;
  }
  return null;
}

/** The first day a post can still go on: today, or tomorrow once today has no whole hour left. */
export const nextFreeDay = (now: Date, zone: string): string => {
  const today = zoneDay(now, zone);
  return newPostTime(today, now, zone) ? today : addDays(today, 1);
};
