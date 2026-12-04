import { addDays, instantOf, zoneDay } from "@/lib/zoned-time";

/** The next `weekday` (0 = Sunday) from today in `zone`, at `time` there: a real instant to show "your time" beside a
 * brand-local posting time (its offset on that date, so a DST change is honoured). Null if that wall time doesn't exist. */
export function nextWeekdayAt(weekday: number, time: string, zone: string, now = new Date()): Date | null {
  let day = zoneDay(now, zone);
  for (let i = 0; i < 7 && new Date(`${day}T00:00:00Z`).getUTCDay() !== weekday; i++) day = addDays(day, 1);
  return instantOf(`${day}T${time}`, zone);
}
