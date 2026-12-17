import { CrmLoading } from "@/components/crm/crm-skeletons";

/** Comes with a prefetched link. Not prefetched, the shell's loading.tsx shows first: it draws the same for this page. */
export default function Loading() {
  return <CrmLoading />;
}
