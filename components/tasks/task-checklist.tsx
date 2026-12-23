"use client";

import { useId, useState } from "react";
import { ArrowDown, ArrowUp, X } from "lucide-react";
import type { TaskChecklistItemDto, TaskDetailDto } from "@/shared";
import { errorMessage } from "@/components/settings/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useInstant } from "@/components/workspace/use-instant";
import { tasksApi } from "@/lib/tasks-api";

/** Lines in order; positions can tie (two quick adds), so the id breaks the tie the same way every time. */
const ordered = (items: TaskChecklistItemDto[]) => [...items].sort((a, b) => a.position - b.position || a.id.localeCompare(b.id));

const iconButton = "flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 pointer-coarse:size-11";

/**
 * The task's checklist: tick, add, move up or down, remove. `canEdit` only hides the controls from people the server
 * would refuse (it allows the owner and tasks.manage); the server still decides. tasksApi announces each saved write
 * (`tasks:changed`) and the peek reads the task again, so the list shows what was saved; a tick shows at once, before
 * that. `settled`: resolves when the peek has read the task after the last write; `onStale`: a tick was refused.
 */
export function TaskChecklist({ base, task, canEdit, settled, onStale }: { base: string; task: TaskDetailDto; canEdit: boolean; settled: () => Promise<unknown>; onStale: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const inputId = useId();
  const { shown: ticks, run: instantly } = useInstant<boolean>();
  const items = ordered(task.checklistItems).map((i) => ({ ...i, done: ticks.get(i.id)?.value ?? !!i.doneAt }));
  if (!canEdit && !items.length) return null;

  async function write(op: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try {
      await op();
      return true;
    } catch (e) {
      setError(errorMessage(e, "Couldn't change the checklist. Try again."));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const tick = async (itemId: string, done: boolean) => {
    setError("");
    try {
      await instantly(itemId, done, () => tasksApi.patchItem(base, task.id, itemId, { done }), settled);
    } catch (e) {
      setError(errorMessage(e, "Couldn't change the checklist. Try again."));
      onStale();
    }
  };

  const add = async () => {
    const t = text.trim();
    if (!t) return;
    if (await write(() => tasksApi.addItem(base, task.id, t))) setText("");
  };
  // Moving renumbers the lines 0..n-1 in the new order, writing only those whose number changes.
  // ponytail: one PATCH per changed line; fine for a checklist of tens, add a bulk reorder route if they grow.
  const move = (from: number, to: number) => {
    const next = [...items];
    const [it] = next.splice(from, 1);
    next.splice(to, 0, it);
    const positions = next.flatMap((x, i) => (x.position === i ? [] : [{ itemId: x.id, position: i }]));
    void write(() => tasksApi.reorderItems(base, task.id, positions));
  };

  return (
    <section aria-labelledby={`${inputId}-h`} className="flex flex-col gap-2">
      <h3 id={`${inputId}-h`} className="text-sm font-medium">
        Checklist{items.length ? ` (${items.filter((i) => i.done).length} of ${items.length})` : ""}
      </h3>
      {items.length ? (
        <ul className="flex flex-col">
          {items.map((item, i) => (
            <li key={item.id} className="flex items-center gap-2 border-b border-border py-1 last:border-0">
              <label className="flex min-w-0 flex-1 items-center gap-2 text-sm pointer-coarse:min-h-11">
                <input
                  type="checkbox"
                  className="size-4 shrink-0 accent-primary"
                  checked={item.done}
                  disabled={!canEdit || busy || ticks.get(item.id)?.saving}
                  onChange={(e) => void tick(item.id, e.target.checked)}
                />
                <span className={item.done ? "break-words text-muted-foreground line-through" : "break-words"}>{item.text}</span>
              </label>
              {canEdit ? (
                <>
                  <button type="button" className={iconButton} disabled={busy || i === 0} onClick={() => move(i, i - 1)}>
                    <ArrowUp className="size-4" aria-hidden="true" />
                    <span className="sr-only">Move “{item.text}” up</span>
                  </button>
                  <button type="button" className={iconButton} disabled={busy || i === items.length - 1} onClick={() => move(i, i + 1)}>
                    <ArrowDown className="size-4" aria-hidden="true" />
                    <span className="sr-only">Move “{item.text}” down</span>
                  </button>
                  <button type="button" className={iconButton} disabled={busy || ticks.get(item.id)?.saving} onClick={() => void write(() => tasksApi.removeItem(base, task.id, item.id))}>
                    <X className="size-4" aria-hidden="true" />
                    <span className="sr-only">Remove “{item.text}”</span>
                  </button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {canEdit ? (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label htmlFor={inputId} className="sr-only">
            New checklist line
          </label>
          <Input id={inputId} value={text} maxLength={300} placeholder="Add a line" disabled={busy} onChange={(e) => setText(e.target.value)} />
          <Button type="submit" size="sm" variant="outline" disabled={busy}>
            Add
          </Button>
        </form>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </section>
  );
}
