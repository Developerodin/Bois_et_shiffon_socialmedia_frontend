import { datePassed } from "@/lib/calendar-filter";

/** " · Date passed" after the date of a post that hasn't gone out (datePassed). */
export function DatePassed({ post }: { post: Parameters<typeof datePassed>[0] }) {
  return datePassed(post, new Date()) ? <span className="font-medium text-warning-ink"> &middot; Date passed</span> : null;
}
