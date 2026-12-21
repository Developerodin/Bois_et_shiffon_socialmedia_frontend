"use client";

import { useState, type FormEvent } from "react";
import { LoaderCircle, Pencil } from "lucide-react";
import { ApiError, errorMessage, request } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { ContentItem } from "@/components/workspace/content-panels";
import { refetchShared } from "@/components/workspace/use-job";
import { renameRefusal } from "@/shared";

/**
 * The pencil beside the editor's heading: the post's name, saved at once and apart from the draft. Where the name is
 * what goes out (renameRefusal) the dialog says why it can't change instead; the server refuses it too.
 */
export function RenamePost({ base, item, onRenamed }: { base: string; item: ContentItem; onRenamed: (title: string) => void }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refusal = renameRefusal(item, item.latest?.body);

  function toggle(next: boolean) {
    setOpen(next);
    setName(item.title);
    setError(null);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { title } = await request<{ title: string }>(`${base}/content/${encodeURIComponent(item.id)}`, { method: "POST", body: JSON.stringify({ action: "rename", from: item.title, title: name }) });
      onRenamed(title);
      setOpen(false);
      // Every list of this business may show the name: read again, the ones not on screen when next opened.
      refetchShared(`${base}/`, true);
    } catch (err) {
      setError(errorMessage(err));
      // Someone else's name is the one to replace now.
      if (err instanceof ApiError && err.code === "name.stale") onRenamed((err.data as { name: string }).name);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={toggle}>
      <DialogTrigger asChild>
        <Button type="button" variant="ghost" size="icon" aria-label="Change the name" title="Change the name" className="size-8 shrink-0"><Pencil aria-hidden /></Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change the name</DialogTitle>
          <DialogDescription>{refusal ?? "This is only the post's name inside the app. It isn't posted, and your draft stays as it is."}</DialogDescription>
        </DialogHeader>
        {refusal ? (
          <DialogClose asChild><Button type="button" variant="outline" className="justify-self-start">Close</Button></DialogClose>
        ) : (
          <form onSubmit={save} className="flex flex-col gap-4">
            <Field label="Name" error={error && <span role="alert">{error}</span>}>
              {({ id, describedBy, invalid }) => (
                <Input id={id} value={name} onChange={(e) => setName(e.target.value)} onFocus={(e) => e.target.select()} aria-describedby={describedBy} aria-invalid={invalid} autoComplete="off" className="h-11" />
              )}
            </Field>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy || !name.trim()}>
                {busy && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
                Save
              </Button>
              <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
