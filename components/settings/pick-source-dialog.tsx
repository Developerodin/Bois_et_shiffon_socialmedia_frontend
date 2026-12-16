"use client";

import { useState } from "react";
import type { Connection } from "@/components/settings/api";
import { GoogleAdsPicker, GoogleSourcesPicker, MetaAdAccountPicker, savedSitesText, type SavedSites } from "@/components/settings/source-pickers";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const WORDS = {
  GOOGLE: { title: "Choose your website", change: "Change website", what: "Analytics shows visits from one website and clicks from one search site." },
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
export function PickSourceDialog({ workspaceId, brandId, provider, logins, onClose, onSaved, onReconnect }: {
  workspaceId: string;
  brandId: string;
  provider: PickProvider;
  /** The brand's working logins of `provider`, the one just connected first. At least one. */
  logins: Connection[];
  onClose: () => void;
  /** What was chosen, in words. */
  onSaved: (text: string) => void;
  /** Connect the provider again, when its login can't be read. */
  onReconnect: () => void;
}) {
  // Google: what is saved already when the other one failed (said when the dialog closes), and a save still running.
  const [saved, setSaved] = useState<SavedSites>({});
  const [busy, setBusy] = useState(false);
  const close = () => {
    if (busy) return;
    const text = savedSitesText(saved);
    if (text) onSaved(text);
    else onClose();
  };
  const props = { workspaceId, brandId, onReconnect };
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : close())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{WORDS[provider].title}</DialogTitle>
          <DialogDescription>{WORDS[provider].what} You can change it here, in Connections.</DialogDescription>
        </DialogHeader>
        {provider === "GOOGLE" ? (
          <GoogleSourcesPicker {...props} logins={logins} saved={saved} busy={busy} onBusy={setBusy} onCancel={close} onSaved={(ok, done) => {
            const all = { ...saved, ...ok };
            setSaved(all);
            if (done) onSaved(savedSitesText(all));
          }} />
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
