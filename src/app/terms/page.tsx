import { Contact, PolicyPage } from "../PolicyPage";

export const metadata = { title: "Terms of Use · LinkVault" };
export default function Terms() {
	return (
		<PolicyPage title="Terms of Use">
			<h2>Who can use LinkVault</h2>
			<p>
				LinkVault is a private bookmark organizer operated from India.
				Use it only if you can agree to these terms and authorize the
				processing described in our{" "}
				<a href="/privacy">Privacy Policy</a> independently. You must be
				at least 13, or 18 in India. A higher local minimum applies
				where required. We do not offer a parental consent process. If
				you are unsure, please wait.
			</p>
			<h2>Your account and vault</h2>
			<p>
				Use your own Google account for optional sync. Protect your
				devices, sign-in, passphrase and recovery key. A Google sign-in
				cannot decrypt your vault. If you lose the passphrase and
				recovery key, we cannot restore access. Download encrypted
				backups before clearing browser data, switching devices or
				deleting your account.
			</p>
			<h2>Your content and responsibilities</h2>
			<p>
				You retain your rights in your material. You give us permission
				to store, transmit and back up your encrypted data solely to
				operate and secure the service. Save only material you may
				lawfully use. Do not infringe rights, distribute illegal
				material, interfere with the service, bypass access controls,
				abuse resources or access another person’s vault.
			</p>
			<p>
				Report infringement through our{" "}
				<a href="/copyright">copyright process</a>. We may limit or
				suspend access for abuse, repeat infringement, security risks or
				a legal obligation. Where practical, we will give notice and an
				opportunity to respond.
			</p>
			<h2>Links and optional previews</h2>
			<p>
				External sites have their own policies. We do not control their
				content or guarantee links will work. Choosing YouTube previews
				sends a video identifier to YouTube. See the{" "}
				<a href="https://www.youtube.com/t/terms">
					YouTube Terms of Service
				</a>{" "}
				and{" "}
				<a href="https://policies.google.com/privacy">
					Google Privacy Policy
				</a>
				.
			</p>
			<h2>Price, availability and changes</h2>
			<p>
				LinkVault is currently free. There is no paid subscription,
				automatic renewal or trial charge. A future paid service would
				require separate agreement. Features may change or become
				unavailable. We will provide reasonable notice of material
				changes before they take effect and request renewed consent when
				required.
			</p>
			<p>
				Keep independent backups. We cannot promise uninterrupted access
				or protection against every loss. These terms do not exclude
				liability or consumer rights that the law protects.
			</p>
			<h2>Leaving LinkVault</h2>
			<p>
				Use Cloud vault → Delete account to remove your cloud account
				and vault. You may also stop using the app and clear its site
				data after exporting your files. For help or complaints, contact{" "}
				<Contact />. Never send passwords, vault keys or private links.
			</p>
		</PolicyPage>
	);
}
