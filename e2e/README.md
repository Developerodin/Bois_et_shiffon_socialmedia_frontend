# End-to-end tests

`shell.spec.ts` signs in as three accounts against **local** dev servers: the Playwright config starts the Server (the server repo, checked out next to this one at `../server` or at `SERVER_DIR`; http://localhost:3101) and the website (http://localhost:3100).
`global-setup.ts` refuses any other host, signs each account in once through `/login` and keeps the session in
`e2e/.auth/<role>.json` (git-ignored). Login is rate-limited per email and IP, so the config runs one worker:

```sh
npx playwright test e2e/shell.spec.ts
# no downloaded Playwright browsers? use the installed Edge:
PLAYWRIGHT_CHANNEL=msedge npx playwright test e2e/shell.spec.ts
```

## Accounts

The global setup signs in before any spec runs, so every run needs the values for each role it signs in, `shell-smoke.spec.ts` included.

`E2E_ROLES` (comma-separated: `owner`, `viewer`, `admin`, `readonly`, `approver`) signs in only those roles, for a run of specs that need no others: `E2E_ROLES=owner npx playwright test e2e/new-screens.spec.ts`. Unset, owner, viewer and admin sign in, and approver too when `E2E_APPROVER_EMAIL` is set (runs without that account keep working); readonly signs in only when named. The saved sessions of roles left out are deleted.
`E2E_REUSE_AUTH=1` uses a role's saved session again when it is less than 12 hours old instead of signing in (login is rate-limited); a saved session the server has ended is noticed and signed in again once. Delete `e2e/.auth/` to force a fresh sign-in.
Both are read from the shell only, never from the server's `.env`.

Put the values in the server repo's `.env` (git-ignored; global-setup takes only the `E2E_*` names from it) or the shell.
There are no defaults: a missing value stops the run. Never commit them. Quote a value that contains `#` (`E2E_OWNER_PASSWORD='pa#ss'`): unquoted, the `.env` reader takes `#` as the start of a comment and signs in with the text before it.

| Variable | Account |
| --- | --- |
| `E2E_OWNER_EMAIL`, `E2E_OWNER_PASSWORD` | Owner of a workspace with at least two businesses, one of which has an earlier Bois & Chiffons conversation for this person (the brand-switch test starts from it). |
| `E2E_VIEWER_EMAIL`, `E2E_VIEWER_PASSWORD` | Workspace role **Member** with the project role **Viewer** on that workspace's businesses (what accepting a project invitation as Viewer gives you). |
| `E2E_ADMIN_EMAIL`, `E2E_ADMIN_PASSWORD` | A platform admin (`User.isPlatformAdmin`), no workspace needed. |
| `E2E_READONLY_EMAIL`, `E2E_READONLY_PASSWORD` | Signed in only when `E2E_ROLES` names `readonly`. A custom workspace role "Read only" (`members.read`, `roles.read`, `brand.read`, `inbox.read`): sees Settings, may change nothing. The server repo's `scripts/settings-fixture.ts` creates it on a throwaway database. |
| `E2E_APPROVER_EMAIL`, `E2E_APPROVER_PASSWORD` | Optional. Workspace role **Member** holding the built-in project role **Approver** on the e2e business. Tests that need it skip, saying so, when it isn't set. If `E2E_ROLES` names `approver`, its values are required, as for any named role. |

How to make them on a local database:

- **Owner**: `npm run db:seed` in the server repo creates the seed owner (password from `SEED_OWNER_PASSWORD`), or use any local
  account that owns a workspace. `npm run set-password -- <email>` in the server repo sets a known password.
- **Viewer**: invite the address from Settings, Team, as a Viewer on each business and accept the invitation, or do the
  same from a script with `joinFromInvitation` (`server/services/accounts.ts`) and the workspace's `viewer` role.
- **Admin**: `npm run platform-admin -- create <email>` in the server repo (prints the password once), or
  `grant <email>` for an existing account.

`stories.spec.ts` seeds a story with the server repo's `npm run seed:story`, which writes only to the pinned dev brand and only when the
database host is listed: set `SEED_ALLOW_DB_HOSTS=<host of DATABASE_URL>` in the server repo's `.env` or the shell (see its `.env.example`).

`phase6.spec.ts`'s hydration block fails on any hydration warning (each fresh load must print none). It loads /calendar, /social,
/connections and the Overview as the owner at 1440 px, and the full-page editor (`/calendar/<id>/edit`, the first post the owner may
edit, read from `GET /content`) at 1440 and 390 px as the owner and as the approver: `-g hydration` runs it alone. Run it on a fresh
`next dev` start and again warm, since a warning can show on one and not the other.

`new-screens.spec.ts` (owner only) checks Quotes, Blog, the weekly digest, the Sales tab, the Shopify connect dialog and the Pulse and Hum
slots at 390, 820 and 1500 px. It writes nothing: fixed lists are answered in the browser. Blog and the digest are skipped while their
flags (`blog`, `digest` in the website's `WEB_FEATURES`, read from the shell or its env files) are off; any other not-found page, or landing on the sign-in page, fails. Its screenshots go to `e2e/screenshots/` (git-ignored).

`time-scheduling.spec.ts` (owner and viewer) saves and clears the business's time zone and posting schedule, so it runs only
against a throwaway stack: a fresh database, the server on 3901 and the website on 3900, started by hand. It skips unless
`PLAYWRIGHT_BASE_URL` is set and it and the base URL both use port 3900, so it never writes through the dev servers on 3100/3101.
Run it with the config that starts no servers:
`PLAYWRIGHT_BASE_URL=http://localhost:3900 E2E_ROLES=owner,viewer E2E_TIME_BASE=/api/v1/workspaces/<workspaceId>/brands/<brandId> npx playwright test -c playwright.t2.config.ts e2e/time-scheduling.spec.ts`
(`E2E_TIME_BASE`: the brand the owner's shell opens). Screenshots go to `E2E_SHOTS` (default `e2e/screenshots/`).

 `test-results/` and reports to `playwright-report/`, both git-ignored.
