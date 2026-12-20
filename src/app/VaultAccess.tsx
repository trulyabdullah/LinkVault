import { LinkStack } from "./LinkStack";
import { Brand } from "./Brand";
import { PolicyLinks } from "./Policies";
import { useState, type FormEvent } from "react";
import {
	ArrowRight, Cloud, FileUp, LoaderCircle, LockKeyhole,
	Monitor, RefreshCw, ShieldCheck,
} from "lucide-react";
import {
	createLocalVault, MIN_PASSPHRASE_LENGTH, prepareRecoveryKey, unlockLocalVault,
	type PendingRecovery, type VaultSession,
} from "../services/vaultSession";
import { localStore, VaultConflictError } from "../services/vaultStorage";
import type { CloudStore, SyncStatus } from "../services/cloudStore";
import { CloudVaultError } from "../services/cloudVault";
import { AccountControls, type useAccount } from "./Account";
import { PassphraseField } from "./PassphraseField";
import { RestoreDialog } from "./VaultBackups";
import { PendingRecoveryDialog } from "./RecoveryKey";
import { VaultSecurity } from "./VaultSecurity";
import { DeleteAccountDialog } from "./DeleteAccountDialog";
import "./access.css";
import "./cloud.css";

export type AccessScreen = "checking" | "create" | "locked" | "unavailable";

type Props = {
	entry: "signup" | "login";
	mode: AccessScreen;
	account: ReturnType<typeof useAccount>;
	cloud: CloudStore | null;
	status: SyncStatus;
	storageError: string;
	switchVault: (cloud: boolean) => void;
	hasRecovery: boolean;
	onOpen: (session: VaultSession) => void;
	onUpdated: (session: VaultSession) => void;
	onDemo: () => void;
	onRetry: () => void;
};

export function VaultAccess({
	entry, mode, account, cloud, status, storageError, switchVault, hasRecovery, onOpen, onUpdated, onDemo, onRetry,
}: Props) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [restoring, setRestoring] = useState(false);
	const [resetting, setResetting] = useState(false);
	const [deleting, setDeleting] = useState(false);
	const [pending, setPending] = useState<PendingRecovery | null>(null);
	const creating = mode === "create";
	const signingIn = entry === "login" && !!account && !account.identity && creating;
	const store = cloud ?? localStore;

	const accountPanel = <>
		<AccountControls account={account} disabled={busy} />
		{account && !account.identity && !signingIn && <div className="local-divider">Or use this browser only</div>}
		{account?.identity && <div role="group" aria-label="Vault location" className="vault-picker">
			<button aria-pressed={!cloud} disabled={busy} onClick={() => switchVault(false)}>
				<Monitor size={16} /> This browser
			</button>
			<button aria-pressed={!!cloud} disabled={busy} onClick={() => switchVault(true)}>
				<Cloud size={17} /> Cloud vault
			</button>
		</div>}
	</>;

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const form = event.currentTarget;
		const fields = new FormData(form);
		const passphrase = String(fields.get("passphrase") ?? "");
		if (creating && passphrase.trim().length < MIN_PASSPHRASE_LENGTH) {
			return setError("Use at least " + MIN_PASSPHRASE_LENGTH + " characters, excluding spaces at either end.");
		}
		if (creating && passphrase !== fields.get("confirmation")) {
			return setError("The two passphrases don’t match.");
		}
		setBusy(true);
		setError("");
		try {
			if (creating && fields.has("enableRecovery")) {
				setPending(await prepareRecoveryKey(null, passphrase, store));
				form.reset();
				setBusy(false);
			} else if (creating) {
				onUpdated(await createLocalVault(passphrase, store));
			} else {
				onOpen(await unlockLocalVault(passphrase, store));
			}
		} catch (reason) {
			if (reason instanceof VaultConflictError || reason instanceof CloudVaultError) setError(reason.message);
			else setError(creating
				? "Couldn’t create a vault. Check that your browser allows site storage and try again."
				: "Couldn’t unlock this vault. Check your passphrase and try again. If it’s correct, the saved data may be damaged.");
			setBusy(false);
		}
	}

	return <main className="access">
		<section className="access-art" aria-label="LinkVault">
			<Brand />
			<LinkStack />
			<div className="art-caption">
				<h2>Your links, kept private<span>.</span></h2>
				<p>Your passphrase stays on this device, even when you sync.</p>
			</div>
		</section>

		<section className="access-panel">
			<div className="access-inner">
				{mode === "checking" ? <div className="checking" role="status">
					<LoaderCircle className="spinning" size={22} /> {cloud ? "Checking cloud vault…" : "Checking this browser…"}
				</div> : mode === "unavailable" ? <>
					<span className="access-icon"><Monitor /></span>
					<h1>Vault unavailable</h1>
					<p className="access-description" role="alert">{storageError ||
						"LinkVault couldn’t read browser storage. Use HTTPS or localhost and allow site storage. Keep your existing browser data intact."}</p>
					{account?.identity && accountPanel}
					<button className="primary" onClick={onRetry}><RefreshCw size={17} /> Try again</button>
				</> : <>
					<span className="access-icon">{creating ? <ShieldCheck /> : <LockKeyhole />}</span>
					<h1>{cloud ? creating ? "Create a cloud vault" : "Unlock cloud vault"
						: signingIn ? "Log in to LinkVault" : creating ? "Create your vault" : "Unlock your vault"}</h1>
					<p className="access-description">{cloud ? creating
						? "Start a new encrypted vault for this account. To copy an existing vault, open This browser first."
						: "Enter your vault passphrase to decrypt your synced bookmarks on this device."
						: signingIn ? "Continue with the Google account you used to set up your cloud vault."
						: creating && account && !account.identity
						? "Use Google for sync or choose a passphrase to keep your bookmarks on this device."
						: creating
						? "Choose a passphrase to encrypt your bookmarks in this browser."
						: "Enter your passphrase to open the bookmarks saved in this browser."}</p>
					{accountPanel}
					{cloud && status.message && <p className="cloud-note" role="status">{status.message}</p>}
					{signingIn ? <p className="signup-alternative">
						New here? <a href="#signup">Create your vault <ArrowRight size={15} /></a>
					</p> : <>
						<form onSubmit={submit} aria-busy={busy} onInput={() => setError("")}>
							<fieldset disabled={busy}>
								<PassphraseField label="Passphrase" name="passphrase" creating={creating} />
								{creating && <>
									<PassphraseField label="Confirm passphrase" name="confirmation" creating />
									<label className="key-check">
										<input name="enableRecovery" type="checkbox" defaultChecked />
										Set up a recovery key
									</label>
								</>}
							</fieldset>
							{error && <p role="alert" className="error">{error}</p>}
							<button disabled={busy} className="primary" type="submit">
								{busy ? <><LoaderCircle className="spinning" size={18} />{creating ? "Creating vault…" : "Unlocking…"}</>
									: <>{cloud ? creating ? "Create cloud vault" : "Unlock cloud vault"
										: creating ? "Create vault" : "Unlock vault"}<ArrowRight size={18} /></>}
							</button>
						</form>
						{!creating && hasRecovery && <button className="recovery-link" disabled={busy}
							onClick={() => setResetting(true)}>Use recovery key</button>}
						<p className="access-note"><LockKeyhole size={15} />{cloud
							? "Your passphrase stays on this device. This account’s cloud vault is separate from the browser-only vault."
							: creating
							? "Only a saved recovery key can reset a forgotten passphrase. Back up your vault before clearing site data."
							: hasRecovery ? "Your vault locks after 15 minutes of inactivity. Use your recovery key to reset a forgotten passphrase."
								: "No recovery key is set up. Unlock with your passphrase to enable recovery in Local vault."}</p>
					</>}
				</>}
				{mode !== "checking" && mode !== "locked" &&
					<div className="access-demo">
						{creating && <button onClick={() => setRestoring(true)} disabled={busy}><FileUp size={16} /> Restore backup</button>}
						<button onClick={onDemo} disabled={busy}>Explore the demo <ArrowRight size={16} /></button>
					</div>}
				{mode !== "checking" && <PolicyLinks notice />}
				{cloud && account?.identity && mode !== "checking" &&
					<button className="account-delete-link" type="button" disabled={busy}
						onClick={() => setDeleting(true)}>Delete account</button>}
			</div>
		</section>
		{restoring && <RestoreDialog current={null} store={store} onRestored={onUpdated} close={() => setRestoring(false)} />}
		{pending && <PendingRecoveryDialog pending={pending} confirmLabel="Finish setup"
			onActivated={onUpdated} close={() => setPending(null)} />}
		{resetting && <VaultSecurity mode="reset" current={null} store={store} onUpdated={onUpdated} close={() => setResetting(false)} />}
		{deleting && cloud && account?.identity && <DeleteAccountDialog
			ownerId={account.identity.id} accountLabel={account.identity.label}
			pending={status.pending} close={() => setDeleting(false)} />}
	</main>;
}
