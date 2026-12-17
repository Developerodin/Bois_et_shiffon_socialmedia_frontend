"use client";

import { useSearchParams } from "next/navigation";
import { Newspaper } from "lucide-react";
import { Badge, Control, Field, Line } from "@/components/settings/settings-skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ListCard, ListDetail } from "@/components/ui/list-detail";

/**
 * What /blog shows while it loads, in the list's own cards: the route (loading.tsx) and the board's load draw the same.
 * `canCreate` is taken as yes by the route, which doesn't know the permissions; `task`: the page came from a task.
 */
export const articlesCard = (canCreate: boolean, task: boolean) => ({
  id: "articles-list",
  title: "Articles",
  description: <Line w="w-20" h="h-[21px]" />,
  top: canCreate ? (
    <div className="flex w-full flex-col gap-3">
      {task ? (
        <div className="flex flex-col gap-2 rounded-xl border border-border bg-muted/50 p-3">
          <Line w="w-full" />
          <Control className="h-8 w-36 self-start" w="w-24" />
        </div>
      ) : null}
      <div className="flex max-w-md gap-2"><Field className="flex-1" w="w-32" /><Control className="h-8 w-18" w="w-8" /></div>
    </div>
  ) : null,
  loading: { label: "Loading articles", row: <div className="flex items-start justify-between gap-2"><Line w="w-32" /><Badge /></div> },
});

export const ArticlePlaceholder = ({ canCreate }: { canCreate: boolean }) => (
  <EmptyState variant="card" icon={Newspaper} title="No article open" description={`Pick an article to read and edit it${canCreate ? ", or add one" : ""}.`} />
);

export function BlogLoading() {
  const task = useSearchParams().has("task");
  return <ListDetail list={<ListCard {...articlesCard(true, task)} />} detail={null} placeholder={<ArticlePlaceholder canCreate />} />;
}
