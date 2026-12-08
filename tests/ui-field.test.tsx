// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Field } from "@/components/ui/field";

afterEach(cleanup);

describe("Field", () => {
  it("labels the control and describes it by hint then error", () => {
    render(
      <Field label="Name" hint="Up to 60 characters" error="Give the role a name.">
        {({ id, describedBy, invalid }) => <input id={id} aria-describedby={describedBy} aria-invalid={invalid} />}
      </Field>,
    );
    const input = screen.getByLabelText("Name");
    const ids = input.getAttribute("aria-describedby")!.split(" ");
    expect(ids.map((i) => document.getElementById(i)!.textContent)).toEqual(["Up to 60 characters", "Give the role a name."]);
    expect(input.getAttribute("aria-invalid")).toBe("true");
  });

  it("no hint or error: nothing to describe", () => {
    render(<Field label="Name">{({ id, describedBy }) => <input id={id} aria-describedby={describedBy} />}</Field>);
    expect(screen.getByLabelText("Name").hasAttribute("aria-describedby")).toBe(false);
  });
});
