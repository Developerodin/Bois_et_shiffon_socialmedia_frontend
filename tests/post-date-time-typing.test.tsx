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
