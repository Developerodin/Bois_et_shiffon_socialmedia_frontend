// @vitest-environment jsdom
import { useState } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { DateTimeField } from "@/components/workspace/post-date-field";

afterEach(cleanup);

function Field() {
  const [when, setWhen] = useState("2026-12-17T10:00");
  return <DateTimeField label="Date and time" value={when} onChange={setWhen} zone="UTC" viewer="UTC" />;
}
const box = () => screen.getByLabelText("Time (24-hour)") as HTMLInputElement;
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const wrong = () => screen.queryByText(/Enter the time as HH:mm/);

it("typing a time: no complaint on the way, shown as HH:mm once whole", () => {
  render(<Field />);
  for (const part of ["2", "23", "23:", "23:5"]) {
    type(part);
    expect([box().value, wrong()]).toEqual([part, null]);
  }
  type("2355");
  expect(box().value).toBe("23:55");
  expect(screen.getByTestId("date-confirm").textContent).toContain("23:55");
});

it("left as an hour it is that hour; left as no time it says so until typing goes on", () => {
  render(<Field />);
  type("23");
  fireEvent.blur(box());
  expect([box().value, wrong()]).toEqual(["23:00", null]);
  type("25");
  expect(wrong()).toBeNull();
  fireEvent.blur(box());
  expect(wrong()).toBeTruthy();
  expect(box().getAttribute("aria-invalid")).toBe("true");
  type("2");
  expect(wrong()).toBeNull();
});

// What the field reports is what gets saved: the date read back shows only for a wall time that can be.
it.each([["emptied after a date was picked", "2026-12-17T07:00", ""], ["not a time, typed before any date", "", "25"]])("a time %s stays unfinished when a date is picked", (_, start, typed) => {
  const reported: string[] = [];
  function Own() {
    const [when, setWhen] = useState(start);
    return <DateTimeField label="New date" value={when} onChange={(w) => { reported.push(w); setWhen(w); }} zone="UTC" viewer="UTC" startTime="07:00" />;
  }
  render(<Own />);
  type(typed);
  fireEvent.blur(box());
  fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-21" } });
  expect([box().value, reported.at(-1)]).toEqual([typed, `2026-12-21T${typed}`]);
  expect(screen.queryByTestId("date-confirm")).toBeNull();
  type("15:00");
  expect(reported.at(-1)).toBe("2026-12-21T15:00");
});
