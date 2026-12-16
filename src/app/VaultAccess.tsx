import { useState, type FormEvent } from "react";
import {
	ArrowRight, FileUp, Link2, LoaderCircle, LockKeyhole,
	Monitor, RefreshCw, ShieldCheck,
} from "lucide-react";
import {
	createLocalVault, MIN_PASSPHRASE_LENGTH, prepareRecoveryKey, unlockLocalVault,
	type PendingRecovery, type VaultSession,
} from "../services/vaultSession";
import { VaultConflictError } from "../services/vaultStorage";
import { AccountControls, type useAccount } from "./Account";
import { PassphraseField } from "./PassphraseField";
import { RestoreDialog } from "./VaultBackups";
import { PendingRecoveryDialog } from "./RecoveryKey";
import { VaultSecurity } from "./VaultSecurity";
import "./access.css";

export type AccessScreen = "checking" | "create" | "locked" | "unavailable";

type Props = {
	mode: AccessScreen;
	account: ReturnType<typeof useAccount>;
	hasRecovery: boolean;
	onOpen: (session: VaultSession) => void;
	onUpdated: (session: VaultSession) => void;
	onDemo: () => void;
	onRetry: () => void;
};

export function VaultAccess({ mode, account, hasRecovery, onOpen, onUpdated, onDemo, onRetry }: Props) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [restoring, setRestoring] = useState(false);
	const [resetting, setResetting] = useState(false);
	const [pending, setPending] = useState<PendingRecovery | null>(null);
	const creating = mode === "create";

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
				setPending(await prepareRecoveryKey(null, passphrase));
				form.reset();
				setBusy(false);
			} else if (creating) {
				onUpdated(await createLocalVault(passphrase));
			} else {
				onOpen(await unlockLocalVault(passphrase));
			}
		} catch (reason) {
			if (reason instanceof VaultConflictError) setError(reason.message);
			else setError(creating
				? "Couldn’t create a vault. Check that your browser allows site storage and try again."
				: "Couldn’t unlock this vault. Check your passphrase and try again. If it’s correct, the saved data may be damaged.");
			setBusy(false);
		}
	}

	return <main className="access">
		<section className="access-art" aria-label="LinkVault">
			<div className="logo"><span><Link2 size={25} strokeWidth={2.6} /></span>LinkVault</div>
			<div className="vault-illustration" aria-hidden />
			<div className="art-caption">
				<h2>Every link in its place.</h2>
				<p>Paste a link to sort it by site. Add tags and notes to find it again.</p>
			</div>
		</section>

		<section className="access-panel">
			<div className="access-inner">
				{mode === "checking" ? <div className="checking" role="status">
					<LoaderCircle className="spinning" size={22} /> Checking this browser…
				</div> : mode === "unavailable" ? <>
					<span className="access-icon"><Monitor /></span>
					<h1>Vault unavailable</h1>
					<p className="access-description" role="alert">LinkVault couldn’t read storage in this browser.
						Use HTTPS or localhost and allow site storage. Keep your existing browser data intact.</p>
					<button className="primary" onClick={onRetry}><RefreshCw size={17} /> Try again</button>
				</> : <>
					<span className="access-icon">{creating ? <ShieldCheck /> : <LockKeyhole />}</span>
					<h1>{creating ? "Create your vault" : "Unlock your vault"}</h1>
					<p className="access-description">{creating
						? "Choose a passphrase to encrypt your bookmarks in this browser."
						: "Enter your passphrase to open the bookmarks saved in this browser."}</p>
					<AccountControls account={account} disabled={busy} />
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
								: <>{creating ? "Create vault" : "Unlock vault"}<ArrowRight size={18} /></>}
						</button>
					</form>
					{!creating && hasRecovery && <button className="recovery-link" disabled={busy}
						onClick={() => setResetting(true)}>Use recovery key</button>}
					<p className="access-note"><LockKeyhole size={15} />{creating
						? "Only a saved recovery key can reset a forgotten passphrase. Back up your vault before clearing site data."
						: hasRecovery ? "Your vault locks after 15 minutes of inactivity. Use your recovery key to reset a forgotten passphrase."
							: "No recovery key is set up. Unlock with your passphrase to enable recovery in Local vault."}</p>
				</>}
				{mode !== "checking" && mode !== "locked" &&
					<div className="access-demo">
						{creating && <button onClick={() => setRestoring(true)} disabled={busy}><FileUp size={16} /> Restore backup</button>}
						<button onClick={onDemo} disabled={busy}>Explore the demo <ArrowRight size={16} /></button>
					</div>}
			</div>
		</section>
		{restoring && <RestoreDialog current={null} onRestored={onUpdated} close={() => setRestoring(false)} />}
		{pending && <PendingRecoveryDialog pending={pending} confirmLabel="Finish setup"
			onActivated={onUpdated} close={() => setPending(null)} />}
		{resetting && <VaultSecurity mode="reset" current={null} onUpdated={onUpdated} close={() => setResetting(false)} />}
	</main>;
}
