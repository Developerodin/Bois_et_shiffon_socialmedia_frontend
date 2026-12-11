"use client";

import dynamic from "next/dynamic";
import type { Connection } from "@/components/settings/api";
import { ListSkeleton } from "@/components/settings/shared";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const loading = () => <ListSkeleton label="Loading" rows={1} />;
// Performance's own pickers, loaded only when one opens: their files carry the tabs' charts.
const GoogleAdsPicker = dynamic(() => import("@/components/performance/ads-tab").then((m) => m.GoogleAdsPicker), { loading });
const SitePicker = dynamic(() => import("@/components/performance/search-tab").then((m) => m.SitePicker), { loading });

/**
 * After a Google Ads or Google login, while the brand has no ad account or site yet: Performance's picker, here, so the
 * person needn't go and find it. The login is connected already; closing this only leaves the choice for Performance.
 */
export function PickSourceDialog({ workspaceId, brandId, provider, logins, onClose, onSaved }: {
  workspaceId: string;
  brandId: string;
  provider: "GOOGLE_ADS" | "GOOGLE";
  /** The brand's working logins of `provider`, the one just connected first. */
  logins: Connection[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const ads = provider === "GOOGLE_ADS";
  return (
    <Dialog open onOpenChange={(open) => (open ? undefined : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{ads ? "Choose your Google Ads account" : "Choose your site"}</DialogTitle>
          <DialogDescription>
            {ads ? "Performance reads spend and purchases from one account." : "Performance reads clicks and positions from Google Search for one site."} You can also do this later in Performance.
          </DialogDescription>
        </DialogHeader>
        {ads ? (
          <>
            <GoogleAdsPicker workspaceId={workspaceId} brandId={brandId} logins={logins} onSaved={onSaved} />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={onClose}>Later</Button>
            </DialogFooter>
          </>
        ) : <SitePicker workspaceId={workspaceId} brandId={brandId} connectionId={logins[0]?.id} onSaved={onSaved} onCancel={onClose} />}
      </DialogContent>
    </Dialog>
  );
}
