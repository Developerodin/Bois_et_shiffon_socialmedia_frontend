/**
 * The audit log's action and record-type codes in plain words. Most codes already read well once split ("campaign.created",
 * "Campaign created"), so only the others are listed, and a code added on the server later still shows as words.
 */

/** The app's own name for a thing, where a code's first part calls it something else. */
const THINGS = new Map([
  ["content", "post"],
  ["opportunity", "idea"],
  ["integration", "connection"],
  ["context_doc", "brand document"],
  ["ai_model", "AI model"],
  ["ai_tier", "AI tier"],
]);

export const ACTION_WORDS: Record<string, string> = {
  "ads.export": "Ads figures exported",
  "analytics.ad_account.chosen": "Ad account chosen",
  "analytics.property.chosen": "Google Analytics property chosen",
  "analytics.search_site.chosen": "Search Console site chosen",
  "approval.product_override": "Post approved despite a product check",
  "approval.quality_override": "Post approved despite a quality check",
  "auth.email_verified_claim": "E-mail address confirmed at sign-in",
  "auth.login": "Signed in",
  "auth.login_failed": "Sign-in failed",
  "auth.password_set_locally": "Password set by a script",
  "blog.article.changes-requested": "Changes requested on a blog article",
  "blog.article.gone-from-shopify": "Blog article no longer in Shopify",
  "blog.shopify-blog.picked": "Shopify blog chosen",
  "brand.posting_slots_set": "Brand posting times set",
  "brand.timezone_set": "Brand time zone set",
  "catalog.pages": "Product pages read from the website",
  "content.autopublish.failed": "Automatic publishing failed",
  "content.board": "Pinterest board changed",
  "content.changes_requested": "Changes requested on a post",
  "content.create": "Post created",
  "content.date.clear": "Post date removed",
  "content.date.move": "Post date moved",
  "content.date.set": "Post date set",
  "content.delete": "Post deleted",
  "content.edit": "Post edited",
  "content.version.main": "Main version chosen",
  "content.export": "Posts exported",
  "content.owner": "Post owner changed",
  "content.package.download": "Post files downloaded",
  "content.rename": "Post renamed",
  "content.publish.cancel": "Scheduled post cancelled",
  "content.publish.failed": "Post failed to publish",
  "content.publish.manual": "Post marked as posted by hand",
  "content.publish.not-posted": "Post marked as not posted",
  "content.publish.partial": "Story partly published",
  "content.publish.partial-done": "Partly published story left as it is",
  "content.publish.pending_verify": "Post waiting to be confirmed as published",
  "content.publish.post-rest": "Rest of a story sent to publish",
  "content.publish.posted": "Post marked as posted",
  "content.publish.published": "Post published",
  "content.publish.settle-frame": "Story frame checked by hand",
  "conversation.drafted": "Conversation reply drafted",
  "conversation.summarized": "Conversation summarised",
  "customer.identity.added": "Customer contact detail added",
  "customer.identity.removed": "Customer contact detail removed",
  "customer.listed": "Customer list opened",
  "customer.retention-deleted": "Inactive customer deleted automatically",
  "customer.searched": "Customers searched",
  "deal.stage": "Deal stage changed",
  "google.review.replied": "Google review answered",
  "integration.connected": "Connection added",
  "integration.disconnected": "Connection removed",
  "opportunity.bulk_filter": "Ideas changed in bulk",
  "opportunity.needs_refresh": "Idea needs a refresh",
  "opportunity.new": "Idea put back as new",
  "plan.set": "Plan changed",
  "platform.admin_created": "Platform admin created",
  "platform.admin_granted": "Platform admin access given",
  "platform.admin_revoked": "Platform admin access removed",
  "platform.x_allowed_set": "X posting allowed or stopped",
  "product.import": "Products imported",
  "quote.customer": "Quote linked to a customer",
  "quote.deal": "Quote linked to a deal",
  "quote.marked-accepted": "Quote marked as accepted",
  "quote.marked-sent": "Quote marked as sent",
  "quote.subtotal-accepted": "Shopify total accepted on a quote",
  "report.export": "Audit report exported",
  // Written when the write to Shopify ends, whether it worked or not: so not "created" or "sent".
  "shopify.article_create": "Shopify article creation",
  "shopify.article_publish": "Shopify article publishing",
  "shopify.article_update": "Shopify article update",
  "shopify.draft_order_create": "Shopify draft order creation",
  "shopify.draft_order_invoice_send": "Shopify invoice sending",
  "shopify.draft_order_update": "Shopify draft order update",
  "task.approve": "Task approved",
  "task.attachment.add": "Task attachment added",
  "task.attachment.remove": "Task attachment removed",
  "task.block": "Task blocked",
  "task.cancel": "Task cancelled",
  "task.checkedLive": "Task checked on the live site",
  "task.checklist.add": "Task checklist item added",
  "task.checklist.remove": "Task checklist item removed",
  "task.checklist.update": "Task checklist item updated",
  "task.cleared-by-audit": "Task cleared by a new audit",
  "task.closed-by-quote": "Task closed with its quote",
  "task.closed-by-system": "Task closed automatically",
  "task.comment": "Task comment added",
  "task.create": "Task created",
  "task.file.add": "Task file added",
  "task.file.remove": "Task file removed",
  "task.from-note": "Tasks suggested from a note",
  "task.markDone": "Task marked as done",
  "task.reopen": "Task reopened",
  "task.replaced-by-audit": "Task replaced by a new audit",
  "task.requestChanges": "Changes requested on a task",
  "task.start": "Task started",
  "task.submitForReview": "Task sent for review",
  "task.take": "Task taken",
  "task.unblock": "Task unblocked",
  "task.update": "Task updated",
  "voice.clone.abandoned": "Unfinished voice clone removed",
  "voice.clone.delete_failed": "Voice clone could not be deleted",
  "voice.clone.owner_removed": "Voice clone removed with its owner",
  "workspace.primary_owner_transferred": "Workspace ownership transferred",
};

const TYPE_WORDS = new Map([
  ["AiModel", "AI model"],
  ["AiTier", "AI tier"],
  ["BrandContextDoc", "Brand document"],
  ["BrandMember", "Project member"],
  ["ContentItem", "Post"],
  ["IntegrationConnection", "Connection"],
  ["Opportunity", "Idea"],
  ["PublicationAttempt", "Publication"],
  ["ReelRender", "Reel"],
  ["ShopifyWrite", "Shopify change"],
  ["Subscription", "Plan"],
  ["User", "Person"],
  ["WorkspaceMember", "Member"],
]);

/** "some-new.thingHappened" as "Some new thing happened"; "" when there is nothing to read. */
const split = (code: string) => {
  const words = code.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`).replace(/[._\s-]+/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export function actionWords(code: string): string {
  if (Object.hasOwn(ACTION_WORDS, code)) return ACTION_WORDS[code];
  const [thing, ...rest] = code.split(".");
  // "platform." only says who wrote the row.
  if (thing === "platform" && rest.length) return split(rest.join(".")) || "Unknown action";
  return split([THINGS.get(thing) ?? thing, ...rest].join(".")) || "Unknown action";
}

export const typeWords = (type: string): string => TYPE_WORDS.get(type) ?? (split(type) || "Record");
