# LinkVault privacy and launch review

Reviewed 17 December 2026 for the local build. This covers the repository, production export and simulated account workflows. A hosting dashboard can add trackers, retain logs or change headers independently. Review the actual deployment and obtain qualified legal advice before relying on the policies.

The [Terms of Use](../src/app/terms/page.tsx), [Privacy Policy](../src/app/privacy/page.tsx) and [copyright page](../src/app/copyright/page.tsx) use LinkVault as the operator name, India as the location and coursesmailesp@gmail.com for contact. Confirm the legal operator name and required business or grievance details before launch. No authority, certification or safe harbor is claimed.

## Six requested checks

| Area | Finding and implemented control | Outstanding action |
| --- | --- | --- |
| Age at sign-up | The original Google button could create an account immediately. [The gate](../src/app/Policies.tsx) now asks a neutral age range and requires agreement to the terms before redirect. No date of birth is requested. Under 13s and teens in India cannot continue. Other teens must confirm independent eligibility. The API requires an eligibility assertion and the current terms version. | This is self-declaration. It does not verify age, parents, residence or the legal capacity of a minor. Review the markets in which teenagers can participate and how to handle reports about children. |
| Fonts | DM Sans already ships in the app through Fontsource. The production policy restricts fonts to the site. The Google Fonts example links in the demo are ordinary bookmarks. | Keep fonts local. Recheck any font or widget change in the browser network panel. |
| Session replay | No replay SDK or analytics recorder was present. Activity listeners reset the lock timer. The paste shortcut only fills the local bookmark form. The production policy restricts scripts and outgoing connections. | Keep hosting analytics and recorder integrations disabled. Do not allow a recorder on vault pages, including passphrases, notes, recovery keys and autofill. |
| Marketing email | No marketing sender, mailing list or campaign template exists. The contact address opens the visitor’s mail app. No campaign was enabled. | Before sending commercial email, verify sender identity and subject lines, identify advertising where required, include a valid physical postal address and working opt-out, test suppression, and honor opt-outs within ten business days. Check stricter rules in each destination. |
| Automatic renewal | The app is free. There is no checkout, paid trial, recurring charge or billing integration. The terms say so. | Before adding billing, place renewal price, frequency, trial end, cancellation terms and material conditions beside acceptance. Require explicit affirmative consent, retain proof, send acknowledgments and required reminders, and provide a direct cancellation path. Review current law when implementing. |
| Copyright and DMCA | Encrypted snapshots can contain user material even without public uploads. The copyright page explains how to report infringement and request review. The terms cover repeat infringers. No agent designation has been verified or filed. | Decide with counsel whether to seek US safe harbor. If appropriate, register an authorized agent through the Copyright Office, publish matching contact information, schedule renewal and implement notice, counter-notice, recordkeeping and repeat-infringer procedures. An email link alone does not designate an agent. |

### Sources and limits

- The [FTC COPPA FAQ](https://www.ftc.gov/business-guidance/resources/complying-coppa-frequently-asked-questions) distinguishes child-directed services from general-audience services with actual knowledge. It does not impose a universal age-screen requirement. A self-declaration cannot override actual knowledge of a child’s age.
- India’s [DPDP commencement notification](https://www.meity.gov.in/static/uploads/2025/11/c56ceae6c383460ca69577428d36828b.pdf) and [2025 Rules, including Rule 10](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf) phase in child-data safeguards. The 18+ threshold in India is a conservative product choice without a verified parental-consent flow. Ask Indian counsel how processing in India affects overseas minors too. [European Commission guidance on children](https://commission.europa.eu/law/law-topic/data-protection/information-business-and-organisations/legal-grounds-processing-data/are-there-any-specific-safeguards-data-about-children_en) explains why age 13 alone does not resolve consent everywhere.
- See [Google’s font privacy information](https://developers.google.com/fonts/faq/privacy), the [GDPR](https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng) and [California Penal Code §631](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=PEN&sectionNum=631.). Whether a particular recording practice is unlawful depends on the facts.
- Marketing and billing checks follow the [FTC CAN-SPAM guide](https://www.ftc.gov/business-guidance/resources/can-spam-act-compliance-guide-business) and [California Business and Professions Code §17602](https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=BPC&sectionNum=17602.).
- The [Copyright Office directory](https://www.copyright.gov/dmca-directory/) and [Section 512 guidance](https://www.copyright.gov/512/) explain designation and notice handling. The [fee FAQ](https://www.copyright.gov/dmca-directory/faq.html) lists $6 for a designation, amendment or resubmission. No fee was incurred.

## Cookies and device data

The notice explains storage before sign-in. **Got it** dismisses the notice without enabling any optional service. **Cookies** reopens it. Google sign-in is optional. No analytics, advertising or session-replay cookies are installed by the app. Do not add an optional integration behind this acknowledgment. Assess each purpose under the applicable local rules and obtain opt-in before nonessential storage where required. See [the ICO’s storage guidance](https://ico.org.uk/for-organisations/direct-marketing-and-privacy-and-electronic-communications/guidance-on-the-use-of-storage-and-access-technologies/what-are-the-exceptions/).

| Item | Purpose and lifetime |
| --- | --- |
| `__Host-lv-access` and `__Host-lv-refresh` | Supabase session tokens in Secure, HttpOnly, SameSite=Lax first-party session cookies. Browser session restoration can prolong them. Sign-out clears them. |
| `__Host-lv-flow` and `__Host-lv-verify` | PKCE verifier and temporary account-deletion verification. Expire in five minutes or earlier on completion or cancellation. |
| Session storage | A signed deletion challenge across the Google redirect. Consumed on return. |
| Local storage | Account ID for selecting an encrypted offline cache and a per-account vault selection. The server authenticates every vault request. Legacy Supabase browser tokens are discarded. |
| IndexedDB | Encrypted vaults remain until removed or the browser evicts them. The separate encrypted preview cache holds at most 32 items. Entries expire after seven days and are cleaned on vault opening. |

The [same-origin handler](../functions/api/linkvault.ts) processes the callback code, checks the user with Supabase and pins requests to that account. It rejects foreign-origin writes and requires JSON plus a custom header. It allows only predefined actions. API responses use no-store. It never needs the vault passphrase. The hosted deletion function separately checks fresh Google authentication and the signed challenge. Sign-out cannot erase an offline device or immediately invalidate every issued access token.

## Vault and recovery review

The browser generates an AES-256 data key. Argon2id derives a wrapping key using a 16-byte salt, 64 MiB of memory, three iterations and four lanes. AES-KW wraps the data key. Each encrypted snapshot uses AES-GCM with a new 12-byte IV. The [backup reader](../src/services/vaultBackup.ts) supports LinkVault/1 without a recovery slot and LinkVault/2 with a recovery wrapper bound to the ciphertext. The browser checks IDs, references and URLs after decryption. A recovery reset requires the matching key. Without a working passphrase or recovery key the operator cannot restore the vault. Old backups retain their own credentials.

The host and Supabase can observe account identifiers, request timing, encrypted size, revisions, IPs and other network metadata. Browser-only vaults stay local. Neither the vault nor previews resist malicious code running inside an unlocked app. Authenticated encryption alone does not prevent replay of an old valid snapshot. Browser storage can be evicted. Maintain an independent encrypted backup.

Direct YouTube previews use only an extracted video ID and omit credentials, tracking parameters and referrers. A check with a public sample returned CORS support for oEmbed and the JPEG host. The sample JPEG was 22,712 bytes. Each attempt uses at most two provider requests and zero LinkVault server calls. A blocked request, timeout or exhausted local budget falls back to a local cover. The synced snapshot contains a random preview reference. Fetched content is never included in exported backups. Review [YouTube’s policies](https://developers.google.com/youtube/terms/developer-policies) again before public availability.

## Verification

- Run `npm test` and `npm run typecheck`. The [privacy regression tests](../test/privacy.test.js) cover the age decision, CSRF, refresh, account isolation, future site rules, URL comparison, provider input and cache boundaries. Keyword checks flag common SDK introductions but cannot find every possible recorder or commercial integration.
- Run `npm run test:cloud`. It builds a fictional provider setup, tests the production UI and real API handler with simulated upstream services, then rebuilds with local settings. It uses no live accounts. The [browser checks](../checks/privacy.js) exercise policy pages, keyboard toggles, tag search, long URLs, previews, reloads and a 5,000-link restore. Test values are synthetic.
- The sample encrypted backup measured 2,236,063 bytes. The desktop browser reported a quota around 10 GiB on the test machine. A 390 × 844 viewport tests layout, not physical phone storage. The same-origin API limits incoming JSON to 24 MiB. Hex encoding roughly doubles encrypted snapshot size in requests. An entire 5,000-link sample across 100 users would consume about 224 MB in raw encrypted data alone. Measure database overhead and network traffic before opening access.
- `npm run build` generates the static pages, CSP hashes, security headers and route allowlist in `out`. Confirm the deployed host sends them. A static directory alone cannot handle accounts.

## Live deployment

The [production site](https://linkvault-736.pages.dev/) uses [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/) with the `linkvault` project and `main` production branch. A Git push does not publish changes. The initial deployment was `e45be8bf`. Use the permanent site address for bookmarks and sign-in. Every deployment-specific URL has its own browser storage.

The home, privacy, terms and copyright pages served HTTP 200 with CSP. The API returned a signed-out state with no-store caching, rejected an anonymous vault request with 401 and a cross-site write with 403, and issued a Secure, HttpOnly, SameSite=Lax verifier. A cancelled OAuth round trip returned to the production site. This check used no Google identity.

On the connected Supabase project we revoked direct execution of the automatic RLS event helper from PUBLIC, anon and authenticated. The event trigger stayed enabled. A transactional test confirmed that it still protects newly created tables and was rolled back. The leaked-password protection advisory remains. Google login is enabled. Email authentication is also enabled at the provider although the app offers Google only. Review email sign-up settings and existing users before disabling any provider.

For a future manual release, first run `npm run typecheck`, `npm test` and `npm run test:cloud`. From the repository root, use Node 24 and a Cloudflare login with Pages access. These commands build, check and publish the app. The last command changes the live site.

```sh
npm run build
node --env-file=.env.local server/preparePages.js linkvault
npx wrangler@4.175.0 pages deploy out --project-name linkvault --branch main
```

The generated Wrangler configuration stays out of Git and contains only the public URL and publishable key as runtime variables. Do not upload the repository, local environment files or privileged keys. Keep the production address and the exact localhost address in [Supabase URL Configuration](https://supabase.com/dashboard/project/ruqtsuciszryhbjnlhdz/auth/url-configuration).

## Pilot checklist

1. Confirm the operator details, target countries, age and parental-consent model, data transfers, actual retention windows and support procedures. Obtain local legal and independent security review. Decide whether to register a copyright agent. Keep a record of decisions.
2. Verify a real Google round trip with a disposable account on the approved origin. Cancel deletion at the final step and verify the account and its cloud vault still work. Reserve any destructive test for a dedicated disposable fixture. Check recovery and backup restoration on physical mobile devices.
3. Keep the Google secret in Supabase and privileged credentials off the client. Verify new deployments against the permanent HTTPS site and test the recovery process with disposable data.
4. Check actual headers, Google callback logs, provider settings, account deletion, sign-out, provider outages and storage eviction. Disable full query-string logging where possible. Monitor function requests, database bytes and egress with a small pilot. Free service for 100 users depends on actual usage.
