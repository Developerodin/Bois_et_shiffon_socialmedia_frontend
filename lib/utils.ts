import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** The type and radius tokens of app/globals.css: without them it would read `text-body` as a colour and drop it. */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["page", "feature", "card-title", "body", "label-strong", "meta", "section"],
      radius: ["card", "control", "inset", "badge"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
