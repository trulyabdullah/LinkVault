import { Contact, PolicyPage } from "../PolicyPage";

export const metadata = { title: "Privacy Policy · LinkVault" };
export default function Privacy() {
	return (
		<PolicyPage title="Privacy Policy">
			<p>
				LinkVault operates from India. Contact <Contact /> for privacy
				requests, security concerns or complaints. The browser-only
				vault works without an account.
			</p>
			<h2>Information we process</h2>
			<p>
				Your browser encrypts links, notes, titles, tags, folders, rules
				and saved preview details before writing them to disk or
				syncing. Search and website sorting run on your device.
				Passphrases, recovery secrets and unlocked vault keys stay on
				your device. Someone with access to an unlocked browser, a
				compromised device or malicious app code could still see your
				data.
			</p>
			<p>
				If you sign in, Google and Supabase handle authentication. They
				may process your Google account identifier, email, basic
				profile, IP address, login times and security events. LinkVault
				uses an account ID and email to identify the vault. Our host and
				Supabase can process requests, device and network information,
				encrypted snapshots, wrapped keys, sizes, revision numbers and
				update times. We do not sell your data, serve ads, record
				sessions or send marketing emails.
			</p>
			<h2>Browser bookmarks</h2>
			<p>
				When you choose an HTML export, LinkVault reads it in your browser.
				The optional desktop extension reads bookmark titles and URLs when
				you ask it to send them to the open import dialog. You review the
				folder counts before saving. Importing does not open the links,
				load previews or change your browser’s bookmarks. Cloud vaults sync
				the encrypted result. You can remove the extension after use.
			</p>
			<h2 id="storage">Cookies and device storage</h2>
			<p>
				When you sign in we use first-party HttpOnly cookies for access
				and refresh tokens for your browser session. Browsers may
				restore sessions. A sign-in verifier and temporary deletion
				verification expire within five minutes. A deletion challenge in
				session storage is consumed on return or removed when the tab
				closes. Google may use its own cookies when you visit its
				sign-in page.
			</p>
			<p>
				IndexedDB holds your encrypted local vault, encrypted cloud
				cache and any cached preview images. Local storage remembers the
				last account ID for offline access and your cloud or local
				selection. You can block storage in browser settings, but saving
				or signing in can then fail. Sign out to clear your session. To
				remove device copies, first export any needed backups and clear
				site data on each device. This also erases the browser-only
				vault and unsynced changes.
			</p>
			<h2>Optional requests to YouTube</h2>
			<p>
				A preview’s text and thumbnail stay in an encrypted cache on
				this device. It holds at most 32 previews. Entries expire after
				seven days and are cleaned up on the next vault opening. Only a
				random preview reference and your preference travel with the
				encrypted vault.
			</p>
			<p>
				Previews start off. Choosing a preview sends the video ID and
				your IP address directly to YouTube and its thumbnail service.
				The app omits your notes, other URL parameters and sign-in
				cookies. Change this in Settings → Privacy. Disabling a preview
				removes saved details from the current vault and its image from
				this device. Earlier backups and requests cannot be recalled.
				Opening a saved link also contacts that website.
			</p>
			<h2>Purposes, providers and retention</h2>
			<p>
				We use data to deliver requested features, protect accounts,
				investigate abuse, answer requests and comply with legal duties.
				Where applicable, we rely on providing the agreed service,
				legitimate interests in security, compliance with law and your
				choice for optional previews. You can withdraw that choice for
				future requests at any time.
			</p>
			<p>
				We use <a href="https://supabase.com/privacy">Supabase</a> for
				accounts and cloud storage and{" "}
				<a href="https://policies.google.com/privacy">Google</a> for
				sign-in and optional previews. Our hosting and email providers
				may process technical records or messages. Processing may take
				place outside your country. Contact us about applicable transfer
				safeguards.
			</p>
			<p>
				We keep account and vault records while your account is active.
				Delete your account from the cloud vault to remove live records.
				Encrypted caches on other devices, downloads, limited provider
				logs and rotating backups may remain. We retain correspondence
				only as needed to handle requests, disputes or legal
				obligations. We cannot recover a lost vault secret.
			</p>
			<h2>Age and your rights</h2>
			<p>
				We do not offer accounts to children under 13, anyone under 18
				in India, or anyone who needs parental authorization. We check
				eligibility before starting sign-in without saving a birth date.
				If you believe an ineligible child has provided information,
				please contact us so we can investigate and remove it where
				appropriate.
			</p>
			<p>
				Depending on your location, you may request access, correction,
				export, restriction or deletion, object to processing, withdraw
				consent, raise a grievance or complain to a data protection
				authority. Email <Contact />. We may need to confirm your
				identity. Please never send your passphrase or recovery key. We
				will post material changes here and provide further notice when
				required.
			</p>
		</PolicyPage>
	);
}
