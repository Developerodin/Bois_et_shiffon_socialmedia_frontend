import { CalendarLoading } from "@/components/calendar/calendar-skeletons";

/** Comes with a prefetched link, and shows on the way between the calendar and a post's pages, where the shell's loading.tsx doesn't. */
export default function Loading() {
  return <CalendarLoading />;
}
