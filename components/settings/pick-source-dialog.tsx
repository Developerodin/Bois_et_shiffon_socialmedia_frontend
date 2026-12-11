"use client";

import { useRef } from "react";
import type { Connection } from "@/components/settings/api";
import { GoogleAdsPicker, GoogleSourcesPicker, MetaAdAccountPicker } from "@/components/settings/source-pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const WORDS = {
  GOOGLE: { title: "Choose your website", change: "Change website", what: "Analytics shows visits from one website and clicks from one search site.", saved: "" },
  META_ADS: { title: "Choose your Meta ad account", change: "Change ad account", what: "Analytics shows spend and purchases from one of the connected accounts.", saved: "Meta Ads account chosen. Analytics shows its numbers after the first sync." },
  GOOGLE_ADS: { title: "Choose your Google Ads account", change: "Change ad account", what: "Analytics shows spend and purchases from one account.", saved: "Google Ads account chosen. Analytics shows its numbers after the first sync." },
};
/** The logins Analytics reads one website or ad account through. */
export type PickProvider = keyof typeof WORDS;
export const isPickProvider = (p: string | null): p is PickProvider => p !== null && Object.hasOwn(WORDS, p);
export const changeLabel = (p: PickProvider) => WORDS[p].change;

/**
 * What Analytics reads from a connected login, asked after the login while nothing is chosen, and again from the
 * provider's "Change" button. The login is connected already: closing this only leaves the choice as it was.
 */
export function PickSourceDialog({ workspaceId, brandId, provider, logins, onClose, onSaved }: {
  workspaceId: string;
  brandId: string;
  provider: PickProvider;
  /** The brand's working logins of `provider`, the one just connected first. At least one. */
  logins: Connection[];
  onClose: () => void;
  /** What was chosen, in words. */
  onSaved: (text: string) => void;
}) {
  const partial = useRef(""); // the website saved, the search site not (or the other way round)
  const close = () => (partial.current ? onSaved(partial.current) : onClose());
  const props = { workspaceId, brandId };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{WORDS[provider].title}</DialogTitle>
          <DialogDescription>{WORDS[provider].what} You can change it here, in Connections.</DialogDescription>
        </DialogHeader>
        {provider === "GOOGLE" ? (
          <GoogleSourcesPicker {...props} logins={logins} onSaved={(text) => onSaved([partial.current, text].filter(Boolean).join(" "))} onPartial={(text) => { partial.current = text; }} onCancel={close} />
        ) : (
          <>
            {provider === "META_ADS" ? <MetaAdAccountPicker {...props} accounts={logins} onSaved={() => onSaved(WORDS[provider].saved)} /> : <GoogleAdsPicker {...props} logins={logins} onSaved={() => onSaved(WORDS[provider].saved)} />}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={close}>Cancel</Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
