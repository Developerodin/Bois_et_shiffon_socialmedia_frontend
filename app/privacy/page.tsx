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
          Connected accounts: when you connect Facebook, Instagram or Threads, we receive the access tokens Meta grants,
          the names and IDs of the Pages and profiles you choose, and the posts and insights those permissions allow.
        </li>
        <li>Connected stores and sites: product and catalogue data from Shopify and site data from Google services you connect.</li>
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
        We keep your information while your account or workspace is active. Customer records, notes and deals are deleted
        24 months after their last activity, and customer messages 13 months after they were sent. Accepted quotes are
        kept as a record of the sale. When you disconnect an account, we delete its access tokens. You can ask us to
        delete your data at any time; see{" "}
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
