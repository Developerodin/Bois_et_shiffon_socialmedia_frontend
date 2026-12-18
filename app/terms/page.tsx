import type { Metadata } from "next";
import { LegalPage, legalContact } from "@/components/legal/legal-page";

export const metadata: Metadata = { title: "Terms of service · Bois & Chiffons" };
// Read LEGAL_CONTACT_EMAIL at request time, not at build.
export const dynamic = "force-dynamic";

export default function TermsPage() {
  return (
    <LegalPage title="Terms of service">
      <p>
        These terms govern your use of the Bois &amp; Chiffons workspace (&ldquo;the app&rdquo;). By signing in, you accept
        them.
      </p>

      <h2>Accounts</h2>
      <p>
        Access is by invitation. Keep your sign-in details private; you are responsible for activity under your account.
        Workspace administrators decide who can see, edit, approve and publish.
      </p>

      <h2>Your content</h2>
      <p>
        You keep the rights to the content you create or upload. You give us permission to store, process and publish it
        only as needed to run the app for you. You confirm that you have the rights to what you upload and publish.
      </p>

      <h2>Connected platforms</h2>
      <p>
        When you connect Facebook, Instagram, Threads, Pinterest, LinkedIn, X, Reddit, YouTube, Shopify, AskCart or Google
        services, you also follow their terms; for YouTube, that is the{" "}
        <a className="underline underline-offset-2" href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
          YouTube Terms of Service
        </a>
        . We publish
        only content that a person in your workspace approved, to the accounts you chose.
      </p>

      <h2>AI drafts</h2>
      <p>
        The app suggests drafts with AI. Drafts can be wrong; review them before approving. You are responsible for what
        you approve and publish.
      </p>

      <h2>Acceptable use</h2>
      <p>Do not use the app to break the law, infringe others&rsquo; rights, send spam, or interfere with the service.</p>

      <h2>Availability and liability</h2>
      <p>
        We work to keep the app available and correct but provide it as is. To the extent the law allows, we are not
        liable for indirect losses or for actions taken by connected platforms.
      </p>

      <h2>Ending use</h2>
      <p>You can stop using the app at any time. We may suspend access that breaks these terms.</p>

      <h2>Contact</h2>
      <p>Questions about these terms: {legalContact()}.</p>
    </LegalPage>
  );
}
