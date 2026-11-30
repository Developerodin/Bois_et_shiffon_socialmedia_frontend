import type { Metadata } from "next";
import { LegalPage, legalContact } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Privacy policy · Bois & Chiffons" };
// Read LEGAL_CONTACT_EMAIL at request time, not at build.
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy policy">
      <p>
        This policy explains how the Bois &amp; Chiffons workspace (&ldquo;the app&rdquo;, &ldquo;we&rdquo;) collects, uses and
        protects information when you use it to plan, write, approve and publish social media content.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>Account details: your name, email address and sign-in information.</li>
        <li>Workspace content: briefs, drafts, captions, images, videos, comments, approvals and tasks you create.</li>
        <li>
          Connected accounts: when you connect Facebook Pages, Instagram, Threads, Pinterest, Reddit or Google Business
          Profile, we receive the access tokens the platform grants, the names and IDs of the Pages, profiles, boards or
          locations you choose, and the posts, messages and insights those permissions allow.
        </li>
        <li>Ad accounts: when you connect Meta ad accounts, read-only spend and results for those accounts.</li>
        <li>
          Connected stores and sites: products, catalogue and order data from Shopify or AskCart, and site data from the
          Google Analytics and Search Console properties you connect.
        </li>
        <li>
          Customer records: the customers, companies, notes, conversations, deals and quotes your team keeps in the app.
        </li>
        <li>Technical data: log entries, device and browser information, used to keep the service secure and working.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To provide the app: drafting, scheduling and publishing posts you approve to the accounts you connected.</li>
        <li>To show performance of your published content.</li>
        <li>To generate drafts with AI providers that process your content on our behalf.</li>
        <li>To secure the service, prevent abuse and fix problems.</li>
      </ul>
      <p>We do not sell your information and do not use data from Meta platforms for advertising or profiling.</p>

      <h2>Sharing</h2>
      <p>
        We share information only with service providers that run the app for us (hosting, storage, email and AI
        processing), with the platforms you ask us to publish to, and where the law requires it.
      </p>

      <h2>Retention and deletion</h2>
      <p>
        We keep your information while your account or workspace is active, with these limits for customer records:
      </p>
      <ul>
        <li>Customer messages are deleted 13 months after they were sent.</li>
        <li>
          Customers, with their notes, conversations and deals, are deleted 24 months after their last activity. This
          rule doesn't cover customers imported from Shopify; they are deleted on request (see data deletion).
        </li>
        <li>Deals and companies no longer linked to a customer are deleted 24 months after their last change.</li>
        <li>
          Expired, declined and cancelled quotes have their personal details removed 24 months after their last change.
          Accepted quotes are kept as a record of the sale, unless the person asks us to delete their data.
        </li>
      </ul>
      <p>
        When you disconnect an account, we delete its access tokens at once. You can ask us to delete your data at any
        time; see{" "}
        <a className="underline underline-offset-2" href="/data-deletion">
          data deletion
        </a>
        .
      </p>

      <h2>Security</h2>
      <p>Access tokens are stored encrypted, connections use HTTPS, and access inside a workspace is limited by role.</p>

      <h2>Your rights</h2>
      <p>You can ask to access, correct, export or delete your information, or object to its use, by writing to {legalContact()}.</p>

      <h2>Changes</h2>
      <p>We will post any change to this policy on this page with a new date.</p>
    </LegalPage>
  );
}
