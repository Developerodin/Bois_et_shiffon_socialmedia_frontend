import type { Metadata } from "next";
import { LegalPage, legalContact } from "@/components/legal/legal-page";
import { featureOn } from "@/lib/features";

export const metadata: Metadata = { title: "Privacy policy · Bois & Chiffons" };
// Read LEGAL_CONTACT_EMAIL at request time, not at build.
export const dynamic = "force-dynamic";

export default function PrivacyPage() {
  // The Business Profile lines describe the reviews copy and daily numbers: said once the `reviews` flag is on for everyone.
  const business = featureOn("reviews", null);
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
          Connected accounts: when you connect Facebook Pages, Instagram, Threads, Pinterest, LinkedIn, X, Reddit, Google
          Business Profile or YouTube, we receive the access tokens the platform grants, the names and IDs of the Pages, profiles, boards or
          locations you choose, and the posts, messages and insights those permissions allow. For X we also keep whether the account has X Premium, and
          what the posts we publish there cost.
        </li>
        <li>Ad accounts: when you connect Meta ad accounts, read-only spend and results for those accounts.</li>
        {business ? (
          <li>
            Google Business Profile: the reviews and daily numbers (calls, direction requests, website clicks and views) of
            the location you connect. We read reviews from Google when you open the page and keep them only in a short
            cache. To alert you to low ratings and count new reviews, we keep each recent review&rsquo;s Google id, star
            rating, dates and whether it has a reply, without the reviewer&rsquo;s name or words, and the daily numbers of
            the last 28 days.
          </li>
        ) : null}
        <li>
          Connected stores and sites: products, catalogue and order data from Shopify or AskCart, and site data from the
          Google Analytics and Search Console properties you connect.
        </li>
        <li>
          Customer records: the customers, companies, notes, conversations, deals and quotes your team keeps in the app.
        </li>
        <li>Problem reports: what you write to us, when, and the page and workspace you were in.</li>
        <li>Technical data: log entries, device and browser information, used to keep the service secure and working.</li>
      </ul>

      <h2>How we use it</h2>
      <ul>
        <li>To provide the app: drafting, scheduling and publishing posts you approve to the accounts you connected.</li>
        <li>To show performance of your published content.</li>
        <li>To generate drafts with AI providers that process your content on our behalf.</li>
        {business ? (
          // Plan 2026-12-22 §12: wording for the owner to confirm (choice 18), and the AI account's retention terms.
          <li>
            If you turn on review replies, the review&rsquo;s text and the reviewer&rsquo;s first name are sent to our AI
            provider to draft a reply. We ask the provider not to store it; it may keep it for a short time for abuse
            checks. Drafts and replies are kept with the review&rsquo;s id for up to 30 days.
          </li>
        ) : null}
        <li>To secure the service, prevent abuse and fix problems.</li>
      </ul>
      <p>We do not sell your information and do not use data from Meta platforms for advertising or profiling.</p>

      <h2>YouTube and Google user data</h2>
      <p>
        The app uses YouTube API Services to publish videos you approve to the YouTube channel you connect. By connecting
        a YouTube channel you agree to the{" "}
        <a className="underline underline-offset-2" href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">
          YouTube Terms of Service
        </a>
        , and Google&rsquo;s handling of your data is described in the{" "}
        <a className="underline underline-offset-2" href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">
          Google Privacy Policy
        </a>
        .
      </p>
      <ul>
        <li>
          What we access: permission to upload videos to your channel, and to read your channel&rsquo;s ID and name so you
          can choose which channel to post to. We don&rsquo;t read your videos, comments, subscribers or analytics.
        </li>
        <li>
          What we store: the channel&rsquo;s ID and name, the access tokens Google grants (encrypted), and the ID and link
          of each video the app uploads for you.
        </li>
        <li>
          How we use it: only to upload the videos, titles and descriptions a person in your workspace approved, at the
          time they chose. We don&rsquo;t share YouTube data with anyone else, and we don&rsquo;t use it for advertising.
        </li>
        <li>
          Removing access: choose Disconnect on the Connections page and we delete the tokens at once. You can also revoke
          the app&rsquo;s access at any time on your{" "}
          <a className="underline underline-offset-2" href="https://myaccount.google.com/permissions" target="_blank" rel="noopener noreferrer">
            Google Account permissions page
          </a>
          .
        </li>
      </ul>
      <p>
        The app&rsquo;s use and transfer of information received from Google APIs, including YouTube, Google Analytics,
        Search Console and Business Profile, adheres to the{" "}
        <a className="underline underline-offset-2" href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noopener noreferrer">
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements. We don&rsquo;t use Google user data to train AI models.
      </p>

      <h2>LinkedIn data</h2>
      <p>
        The app uses LinkedIn&rsquo;s APIs to publish posts you approve to the LinkedIn Pages you manage. LinkedIn&rsquo;s
        handling of your data is described in the{" "}
        <a className="underline underline-offset-2" href="https://www.linkedin.com/legal/privacy-policy" target="_blank" rel="noopener noreferrer">
          LinkedIn Privacy Policy
        </a>
        .
      </p>
      <ul>
        <li>
          What we access: the list of LinkedIn Pages you manage and your role on each, so you can choose which Pages to
          connect, and permission to publish posts and images to those Pages. We don&rsquo;t read your connections,
          messages, comments or followers.
        </li>
        <li>
          What we store: the ID and name of each Page you connect, the access tokens LinkedIn grants (encrypted), and the
          ID and link of each post the app publishes. We don&rsquo;t store your LinkedIn profile.
        </li>
        <li>
          How we use it: only to publish the posts and images a person in your workspace approved, at the time they chose.
          We don&rsquo;t share LinkedIn data with anyone else, and we don&rsquo;t use it for advertising or to train AI
          models.
        </li>
        <li>
          Removing access: choose Disconnect on the Connections page and we delete the tokens at once. You can also remove
          the app at any time in LinkedIn under Settings, Data privacy,{" "}
          <a className="underline underline-offset-2" href="https://www.linkedin.com/mypreferences/d/permitted-services" target="_blank" rel="noopener noreferrer">
            Permitted services
          </a>
          .
        </li>
      </ul>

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
          rule doesn&rsquo;t cover customers imported from Shopify; they are deleted on request (see data deletion).
        </li>
        <li>Deals and companies no longer linked to a customer are deleted 24 months after their last change.</li>
        {business ? (
          <li>
            Our copy of your Google reviews is deleted within 30 days of the review&rsquo;s last change on Google, and the
            daily Business Profile numbers after 28 days; both at once if you disconnect the location. A reply you post
            through the app is kept in your activity record with the review&rsquo;s id for up to 30 days; after that only
            who replied and when are kept.
          </li>
        ) : null}
        <li>
          Expired, declined and cancelled quotes have their personal details removed 24 months after their last change.
          Accepted quotes are kept as a record of the sale, unless the person asks us to delete their data.
        </li>
      </ul>
      <p>
        Problems you report are deleted 90 days after we have dealt with them, and never later than 12 months after you
        sent them.
      </p>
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
