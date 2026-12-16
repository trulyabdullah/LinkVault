# LinkVault

Paste a link once, find it later, and keep its contents private. A bookmark belongs to exactly one folder. It can have many tags. A site rule chooses the default folder for future saves.

## Start here

Run `npm run dev` in this folder and open the local URL printed by Next.js. Use **Explore the demo** for nine temporary bookmarks, or **Create vault** to start an empty library in this browser. Pick a unique practice passphrase of at least 12 characters and keep a copy somewhere safe. Refreshing locks a saved vault. Use the same browser profile and address, including the port, to reopen it.

**Try the local vault** — Save a public link with a tag and a note, mark it as a favorite, and refresh. Try a wrong passphrase, then enter the correct one and search for a word in your note. Clear the search and check Favorites. Use **Lock vault** when you finish.

Your vault stays in this browser unless you download a backup. There is no cloud sync. Clearing site data removes the local copy. Use practice links while the security design is under review.

### Passphrase and recovery

- **Local vault** → **Change passphrase** asks for the current passphrase and a new one twice. The active recovery key stays valid.
- New vaults offer a recovery key by default. To enable recovery later, replace a lost key or turn it off, open **Local vault** → **Recovery key** and enter the current passphrase.
- Save the displayed key separately from your vault and backups. The downloaded text file contains the secret in plain text. Anyone with the key and a matching vault can read the contents. LinkVault cannot show the key again. A new key takes effect only after you confirm that you saved it.
- If you forget the passphrase, choose **Use recovery key** on the unlock screen. Enter the active key, set a new passphrase and save the replacement key. Confirming replaces both credentials for this browser. Without either credential, a locked vault cannot be opened.
- Download a fresh backup after changing credentials. Earlier files still use the credentials they had when saved. Keep any old keys you still need for those files separate from the backups. A recovery key alone cannot recreate deleted bookmarks.

### Back up and restore

1. In the sidebar, choose **Local vault** → **Download backup**. On a phone, open the navigation menu first. Save the encrypted `.linkvault` file somewhere separate from this browser. The file contains the version open in that tab. Download a new copy after important edits.
2. In a fresh browser profile, choose **Restore backup** on the create screen. Select the file and enter the passphrase used when it was downloaded. If recovery was enabled at the time, you can also select **Use recovery key**, enter the matching key and set a new passphrase. Choose **Verify backup**, check the counts, save any replacement key and select **Restore vault**.
3. To replace an existing vault, unlock it and use **Local vault** → **Restore backup**. Download your current vault first if you want to keep its changes. **Replace vault** overwrites the whole local copy. A passphrase-based restore brings back the file’s original credentials.

If you cannot unlock the current browser’s vault, restore a known-good backup in a separate browser profile to preserve the local copy.

Work through one visible behavior at a time. Predict the result, run the example, read the code, then change one thing and run the tests again. Use sample links until the encryption and privacy checks pass.

1. Run `npm run demo` with Node 24 to see a site remembered, a bookmark moved and a duplicate caught.
2. Read [the first lesson](docs/first-save.md) alongside [saveBookmark](src/services/bookmarkService.ts).
3. Run `npm test` and `npm run typecheck`. On Windows, use `npm.cmd` in place of `npm` if PowerShell blocks the npm script.
4. Run `node checks/vaultStorage.js` to test in-memory IndexedDB and `node checks/vaultBackup.js` to check the file format. To test the actual site, run `npm run build` followed by `node checks/browser.js`. The browser check launches installed Chrome in isolated profiles and serves the static export on a temporary loopback port. For Edge, set `BROWSER_CHANNEL` to `msedge`.

## Follow one edit through the code

1. [Home](src/app/page.tsx) checks IndexedDB after the component mounts. An empty database leads to creation, a saved record leads to unlock, and a read failure offers a retry. The demo uses a separate state.
2. [VaultAccess](src/app/VaultAccess.tsx) sends the passphrase to the [session service](src/services/vaultSession.ts). Unlocking recovers the vault key and checks the decrypted structure before rendering the dashboard.
3. [Dashboard](src/app/Dashboard.tsx) sends every edit, including stars and Undo, through `apply`. Follow `onChange` back to Home and then to `saveChanges`. Only a successful write replaces the displayed vault.
4. [Vault storage](src/services/vaultStorage.ts) checks that the previous encrypted record still matches before writing in the same transaction. If a second tab changed it, copy any unsaved draft before reloading.
5. Locking drops the open session and unmounts the dashboard. Reloading reads the encrypted record again. No passphrase is needed for individual saves while the session stays open.
6. For a restore, [readVaultBackup](src/services/vaultBackup.ts) reads the header, salt, wrapped key, optional recovery wrapper, IV and encrypted contents. [prepareVaultRestore](src/services/vaultSession.ts) unlocks and validates it in memory. The [restore dialog](src/app/VaultBackups.tsx) receives counts, any newly generated recovery key and a function that saves the checked record only after confirmation. A competing edit in another tab stops the replacement.

`LinkVault/1` files use a passphrase only. `LinkVault/2` adds a second AES-KW wrapper under a random 256-bit recovery key. AES-GCM authenticates the recovery wrapper with the vault contents. A passphrase change rewraps the same vault key with a new salt. Anyone who retained that underlying vault key can still decrypt later data encrypted with it. Setting up, replacing, removing or using recovery generates a fresh vault key and re-encrypts the local copy.

## What was already here

Review of the original project at `99f0972`. The repository had 11 tracked files. Git internals and installed dependencies are generated or managed separately.

| File | What we can build on | What needed work |
| --- | --- | --- |
| [bookmark.ts](src/types/bookmark.ts) | A single folder ID, tag IDs, notes, favorite and timestamps | Check references in the service. An edited URL needs revalidation and a duplicate check against other IDs. |
| [folder.ts](src/types/folder.ts) | Stable ID, display name and creation date | Keep site rules separate so a rename preserves the destination. |
| [tag.ts](src/types/tag.ts) | A reusable name with a stable ID | Build tag operations and remove dangling IDs on deletion. |
| [url.ts](src/utils/url.ts) | HTTP(S) checks, hostname extraction and 8 hostnames for 7 services | Several sites and mobile links returned Unknown. The original parser repeated work. |
| [folderService.ts](src/services/folderService.ts) | Trimmed names and case-insensitive reuse worked | A module-level array couldn't represent separate vaults or persist on refresh. |
| [bookmarkService.ts](src/services/bookmarkService.ts) | A starting point for duplicate lookup | No code inserted bookmarks. Node failed to import `url.js` because the project runs TypeScript directly and emits no JavaScript. |
| [test.js](test.js) | All 10 original examples printed true | Printing false would still exit successfully. Use named assertions. |
| [package.json](package.json) | ES modules and TypeScript | The test script always failed. There was no UI framework or dev server. |
| [package-lock.json](package-lock.json) | Reproducible TypeScript 7.0.2 install | Keep it. No new package needed for the first feature. |
| [tsconfig.json](tsconfig.json) | Strict checks, including unchecked array access | Align imports with the Node runtime. Keep strict checks when integrating Next.js. |
| [.gitignore](.gitignore) | Covers dependencies, local environment files and build output | Add `.next/` and `out/` when the UI lands. |

## Build order

### 1. Save a bookmark in memory

- [x] Validate a URL, identify known websites and group aliases such as YouTube and youtu.be.
- [x] On a first visit to an unknown host, ask for a folder. Create or reuse the chosen folder, then remember that host. Keep other subdomains independent.
- [x] Return the existing bookmark for a duplicate anywhere in the vault. Move a bookmark to another existing folder without changing its site's rule.

**Checkpoint** — Save two links from one unknown site with a move in between. Only the first needs a folder choice. Repeat the first URL and verify that the vault still has two bookmarks.

### 2. Put the save flow on screen

- [x] Add React and the Next.js App Router with a [static export](https://nextjs.org/docs/app/guides/static-exports), a client component for the vault and local CSS.
- [x] Add a paste field, Save button, folder picker, folder list and bookmark rows. Show the destination and offer to edit an existing duplicate.
- [x] Start with React state. Show a temporary-data warning, labeled inputs, visible focus, inline errors and a mobile folder drawer.

**Checkpoint** — Repeat the demo through the interface on a phone-sized screen and with just the keyboard. Learn controlled forms, props and state updates.

### 3. Edit, organize and delete safely

- [x] Add bookmark editing, favorite toggling, moving and deletion with undo. Check edited URLs against other bookmarks.
- [x] Add folder creation, renaming and deletion. Move contents before removing a folder and forget its rules.
- [ ] Let users inspect and change a rule without moving previous saves.
- [x] Build tag creation, renaming, deletion, attachment and removal. Deleting a tag keeps every bookmark.

**Checkpoint** — Rename a folder and a tag, then delete both. Verify all bookmarks still have exactly one valid folder and every tag ID resolves. Learn immutable array updates and relationships by ID.

### 4. Find links locally

- [x] Search titles, URLs and tag names. Filter by one folder or tag and sort by date or title.
- [x] Add note and folder name search and a Favorites view.
- [ ] Combine multiple tag filters.
- [ ] Keep the original URL for opening. Compare parsed URLs conservatively. Treat different video IDs, search terms, timestamps and fragments as distinct. Add site-specific equivalences only with examples showing what must stay distinct.

**Checkpoint** — Find a link by a word in its note plus two tags. Clear the filters and recover the full list. Searches should produce no network requests.

### 5. Protect data before persistence

- [ ] Write down what the service can see and the recovery policy below. Agree on a versioned encrypted format and review the design before storing real data.
- [x] Create a local vault, unlock it, commit encrypted changes and lock manually or after 15 minutes of inactivity. Store the wrapped vault key, its version and salt, the IV and ciphertext in [IndexedDB](https://developer.mozilla.org/en-US/docs/Web/API/IndexedDB_API).
- [x] Add passphrase changes and offline recovery for local vaults and encrypted backups.
- [x] Add encrypted export and import. Check the format version, decrypted structure, IDs and URLs. Preview before replacement and preserve the existing vault if a write fails.
- [ ] Measure storage limits and test restoring large vaults across browsers and phones.

**Checkpoint** — Refresh into a locked vault. Try a wrong passphrase, a corrupted backup and a successful recovery on a second browser. No failure should overwrite good data. Learn async code and browser storage.

### 6. Add accounts and encrypted sync

- [ ] Start with [Google sign-in through Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google). First sign-in creates an account. Handle sign-out, session expiry, switching accounts, and explicit import of a local vault.
- [ ] Use one encrypted snapshot per account initially. Store an owner ID, revision, encrypted payload, protected key material and required format parameters. Isolate accounts using [Postgres row-level security](https://supabase.com/docs/guides/database/postgres/row-level-security) on every operation.
- [ ] Save only after edits, batch changes and check the expected revision atomically. Fetch only changed snapshots. If two devices edit concurrently, keep the local changes and surface a conflict instead of silently overwriting either copy. Plan smaller encrypted records if snapshots get expensive.
- [ ] Add account deletion with fresh authentication, explicit confirmation and an optional encrypted export. A [server-side function](https://supabase.com/docs/reference/javascript/auth-admin-deleteuser) verifies the caller and deletes that account and its vault. Keep admin credentials off the client. Clear local state and disclose backup retention and offline-device limits.

**Checkpoint** — Unlock the same account on two devices. Test concurrent writes, denied access between two users, sign-out and deletion. Learn authentication, authorization and conflict handling.

### 7. Prepare the first 100 users

- [ ] Add browser tests for the complete save, search, recovery and delete flows. Check accessibility, phone layouts, offline errors, long URLs, empty states and performance with a large sample vault.
- [ ] Review dependencies, content security policy, input handling, key management, database policies and recovery with a security reviewer before relying on privacy claims. Check browser storage, traffic and logs with distinctive fake secrets.
- [ ] Deploy the static build to a [Cloudflare Pages subdomain](https://developers.cloudflare.com/pages/framework-guides/nextjs/deploy-a-static-nextjs-site/). Test with your own sample data first, then invite a small group. Check usage before widening access. Publish clear privacy, recovery, deletion and backup guidance.

**Checkpoint** — A new user can sign up, save a link, retrieve it elsewhere, recover a backup and delete their account. Record actual storage and bandwidth before opening registration further.

## What end-to-end encryption means here

The browser handles every URL, title, folder, tag, note, favorite, site rule, duplicate check and search. Devices exchange encrypted data through the server. Signing in allows retrieval of encrypted data. Unlocking it requires a separate secret that stays on the device.

1. Generate a random vault key on the device. Derive a separate key from a strong vault passphrase and random salt using a reviewed [Argon2id](https://www.rfc-editor.org/rfc/rfc9106.html) implementation. Benchmark on phones. Use that key to encrypt the vault key, following [OWASP key-management guidance](https://cheatsheetseries.owasp.org/cheatsheets/Cryptographic_Storage_Cheat_Sheet.html#encrypting-stored-keys).
2. Use authenticated encryption for data and key protection. With [AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams), every encryption under the same key needs a unique IV. Authenticate the vault identity, purpose and version. Keep salts, parameters and IVs with the encrypted data. Keep the raw keys and passphrase out of storage, requests and logs.
3. Give the user a high-entropy recovery key to keep offline. It protects a second copy of the vault key. A login reset alone cannot decrypt data. Losing both unlock methods and all unlocked devices means losing the vault. A backup also matters if the server copy disappears.
4. Remove access to decrypted state on lock, inactivity or sign-out. Skip remote previews, favicon lookups, analytics and sensitive query strings. They can reveal saved sites. Opening a link intentionally still contacts the destination.

**Limits** — The service can see account information, network activity, sizes and timing. Encryption cannot protect an unlocked page against malicious JavaScript, a compromised device or a host serving modified code. Old valid snapshots can also be replayed. Document these risks and obtain review of the actual implementation. [Web Crypto guidance](https://developer.mozilla.org/en-US/docs/Web/API/Web_Crypto_API) explains why correct algorithms alone are insufficient.

## Staying at $0

Checked 15 December 2026. These are planning assumptions. Recheck before launch.

- [Cloudflare Pages Free](https://developers.cloudflare.com/pages/platform/limits/) offers 500 builds a month. Use the included subdomain and static files.
- [Supabase Free](https://supabase.com/pricing) lists 50,000 monthly active users, a 500 MB database and 5 GB egress. A project can pause after a week without activity. [Default auth email](https://supabase.com/docs/guides/auth/auth-smtp) is restricted to team addresses, which is why Google sign-in comes first.
- Suppose 100 users each keep 500 links averaging 2 KB apiece after encryption and encoding. That is roughly 100 MB of payload before database overhead. One full download per user per day for 30 days is about 3 GB. Two per day would use about 6 GB, already above the listed egress allowance.
- Measure actual encrypted sizes and downloads, check usage at 10, 25, 50 and 100 users, limit payload sizes and pause invitations if needed. Keep plans free, skip attachments and preview services, and retain encrypted exports. User count alone cannot guarantee cost.
