import type { Metadata } from "next";
import { LegalPage, legalContact } from "@/components/legal/legal-page";
import { featureOn } from "@/lib/features";

export const metadata: Metadata = { title: "Data deletion · Bois & Chiffons" };
// Read LEGAL_CONTACT_EMAIL at request time, not at build.
export const dynamic = "force-dynamic";

export default function DataDeletionPage() {
  // The Google review lines: said once the `reviews` flag is on for everyone (as the privacy page).
  const business = featureOn("reviews", null);
  return (
    <LegalPage title="Delete your data">
      <p>You can remove the data the Bois &amp; Chiffons workspace holds about you and your connected accounts at any time.</p>

      <h2>Disconnect a connected account</h2>
      <ul>
        <li>
          In the app, open Connections (or Settings, then Connections) and choose Disconnect on the account. We delete the
          stored access tokens at once.
        </li>
        <li>
          Or, on Facebook, open Settings &amp; privacy, then Settings, then Business integrations (or Apps and websites),
          find Bois &amp; Chiffons and remove it. On Instagram and Threads, remove it under Website permissions or Apps and
          websites.
        </li>
        <li>
          For YouTube and other Google services, remove the app on your{" "}
          <a className="underline underline-offset-2" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
            Google Account permissions page
          </a>
          .
        </li>
      </ul>

      <h2>Delete everything</h2>
      <p>
        Write to {legalContact()} from the email address you sign in with, asking us to delete your data. We confirm the
        request and delete your account, the tokens, the content and insights we stored from your connected accounts
        {business ? ", the ratings and dates of your recent Google reviews and the daily Business Profile numbers" : ""}, and
        any customer records about you (contact details, notes, conversations, deals and quotes) within 30 days, except
        where the law requires us to keep a record.
      </p>
      {business ? (
        <>
          <h2>If you wrote a Google review</h2>
          <p>
            We don&rsquo;t store your name or what you wrote in a Google review. If you change or delete it on Google, our
            pages show that within a minute, and the rating and date we keep are deleted within 30 days. A reply the
            business writes to you is kept in its records for up to 30 days.
          </p>
        </>
      ) : null}
    </LegalPage>
  );
}
