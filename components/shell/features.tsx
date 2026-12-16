"use client";

import { createContext, useContext, type ReactNode } from "react";

/**
 * The web feature flags on for this workspace (lib/features.ts featuresOn), for client components deep in the tree
 * that would otherwise need a prop through every caller. Outside the provider (tests, isolated renders): none. The shell
 * layout wraps only the page in it: the top bar, the sidebar and the assistant are outside and take `features` as a prop.
 */
const Features = createContext<readonly string[]>([]);

export function FeaturesProvider({ features, children }: { features: readonly string[]; children: ReactNode }) {
  return <Features.Provider value={features}>{children}</Features.Provider>;
}

export const useFeatureOn = (feature: string) => useContext(Features).includes(feature);
