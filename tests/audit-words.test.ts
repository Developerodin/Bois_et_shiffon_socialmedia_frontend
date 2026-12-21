import { describe, expect, it } from "vitest";
import { ACTION_WORDS, actionWords, typeWords } from "@/lib/audit-words";

/** Every action the server writes to the audit log (its auditEvent writes and their helpers), 2026-12-15. */
const ACTIONS = `
ads.budget.cleared ads.budget.set ads.export agent.run.requested ai_model.added ai_model.deleted ai_model.updated ai_tier.updated
analytics.ad_account.chosen analytics.property.chosen analytics.search_site.chosen approval.product_override approval.quality_override
auth.email_verified_claim auth.login auth.login_failed auth.password_set_locally
blog.article.approved blog.article.archived blog.article.changes-requested blog.article.created blog.article.deleted blog.article.edited
blog.article.gone-from-shopify blog.article.written blog.shopify-blog.picked
brand.automations_changed brand.created brand.details_edited brand.languages_changed brand.posting_slots_set brand.timezone_set brand.updated
campaign.archived campaign.created campaign.updated catalog.pages company.created company.edited company.erased
content.approved content.autopublish.failed content.board content.changes_requested content.create content.date.clear content.date.move content.date.set
content.delete content.edit content.export content.owner content.package.download content.photo.removed content.products_switched
content.publish.cancel content.publish.failed content.publish.manual content.publish.not-posted content.publish.partial content.publish.partial-done
content.version.main content.publish.pending_verify content.publish.post-rest content.publish.posted content.publish.published content.publish.settle-frame content.rejected content.rename
context_doc.confirmed context_doc.draft_saved
conversation.created conversation.drafted conversation.message.logged conversation.summarized conversation.updated
customer.created customer.edited customer.erased customer.exported customer.identity.added customer.identity.removed customer.listed customer.merged
customer.note.added customer.note.deleted customer.retention-deleted customer.searched customer.viewed
deal.created deal.edited deal.stage google.post.created google.review.replied inbox.reply.sent integration.connected integration.disconnected
invitation.accepted invitation.created invitation.resent invitation.revoked member.removed member.role_changed
opportunity.archived opportunity.bulk_filter opportunity.dismissed opportunity.expired opportunity.needs_refresh opportunity.new opportunity.planned
opportunity.shortlisted opportunity.snoozed password.reset password.reset_requested plan.set
platform.admin_created platform.admin_granted platform.admin_revoked platform.currency_rate_set platform.person_viewed platform.workspace_viewed platform.x_allowed_set
product.created product.deleted product.import product.updated project.member_added project.member_removed project.role_changed
quote.accepted quote.cancelled quote.created quote.customer quote.deal quote.declined quote.deleted quote.edited quote.expired quote.marked-accepted
quote.marked-sent quote.revised quote.subtotal-accepted reel.render.failed report.export role.created role.deleted role.updated
shopify.article_create shopify.article_publish shopify.article_update shopify.draft_order_create shopify.draft_order_invoice_send shopify.draft_order_update
story-checks.redacted task.approve task.attachment.add task.attachment.remove task.block task.cancel task.checkedLive task.checklist.add task.checklist.remove
task.checklist.update task.cleared-by-audit task.closed-by-quote task.closed-by-system task.comment task.create task.file.add task.file.remove task.from-note
task.markDone task.reopen task.replaced-by-audit task.requestChanges task.start task.submitForReview task.take task.unblock task.update
voice.clone.abandoned voice.clone.consent_withdrawn voice.clone.created voice.clone.delete_failed voice.clone.deleted voice.clone.owner_removed
voice.clone.renamed voice.clone.used workspace.created workspace.primary_owner_transferred`.trim().split(/\s+/);

const TYPES = `AdBudget AgentRun AiModel AiTier BlogArticle Brand BrandContextDoc BrandMember BrandProfile Campaign Company ContentItem Conversation CurrencyRate
Customer Deal IntegrationConnection Invitation Opportunity Product PublicationAttempt Quote ReelRender ShopifyWrite Subscription Task TaskComment User Voice
Workspace invitation member role`.trim().split(/\s+/);

describe("audit actions in words", () => {
  it.each([
    ["content.approved", "Post approved"],
    ["plan.set", "Plan changed"],
    ["auth.login", "Signed in"],
    ["content.create", "Post created"],
    ["content.publish.pending_verify", "Post waiting to be confirmed as published"],
    ["opportunity.shortlisted", "Idea shortlisted"],
    ["integration.connected", "Connection added"],
    ["member.role_changed", "Member role changed"],
    ["platform.workspace_viewed", "Workspace viewed"],
    ["ai_model.updated", "AI model updated"],
    ["task.submitForReview", "Task sent for review"],
  ])("%s is %s", (code, words) => expect(actionWords(code)).toBe(words));

  it("reads as a sentence for every action the server writes", () => {
    // A bare verb ("Task create") or a leftover code mark means the action needs its own words.
    const bad = ACTIONS.map(actionWords).filter((w) => !/^[A-Z][A-Za-z’ -]+$/.test(w) || /\b(create|delete|edit|add|remove|export|cancel|import|set locally)$/.test(w));
    expect(bad).toEqual([]);
  });

  it("only lists actions the server writes", () => {
    expect(Object.keys(ACTION_WORDS).filter((k) => !ACTIONS.includes(k))).toEqual([]);
  });

  it("makes an unknown code readable, never blank", () => {
    expect(actionWords("platform.person_suspended")).toBe("Person suspended");
    expect(actionWords("some-new.thingHappened")).toBe("Some new thing happened");
    expect(actionWords("toString")).toBe("To string");
    expect(actionWords("platform")).toBe("Platform");
    expect(actionWords("")).toBe("Unknown action");
    expect(actionWords("._")).toBe("Unknown action");
  });
});

describe("record types in words", () => {
  it.each([
    ["ContentItem", "Post"],
    ["User", "Person"],
    ["member", "Member"],
    ["WorkspaceMember", "Member"],
    ["IntegrationConnection", "Connection"],
    ["BlogArticle", "Blog article"],
    ["AiTier", "AI tier"],
    ["SomethingNew", "Something new"],
    ["", "Record"],
  ])("%s is %s", (type, words) => expect(typeWords(type)).toBe(words));

  it("has no run-together name for any type the server writes", () => {
    expect(TYPES.map(typeWords).filter((w) => !/^([A-Z][a-z]+|AI)( [a-z]+)*$/.test(w))).toEqual([]);
  });
});
