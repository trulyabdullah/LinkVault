import { useState, type FormEvent } from "react";
import {
	ArrowRight, Eye, EyeOff, KeyRound, Link2, LoaderCircle, LockKeyhole,
	Monitor, RefreshCw, ShieldCheck,
} from "lucide-react";
import {
	createLocalVault, MIN_PASSPHRASE_LENGTH, unlockLocalVault, type VaultSession,
} from "../services/vaultSession";
import { VaultConflictError } from "../services/vaultStorage";
import "./access.css";

export type AccessScreen = "checking" | "create" | "locked" | "unavailable";

type Props = {
	mode: AccessScreen;
	onOpen: (session: VaultSession) => void;
	onDemo: () => void;
	onRetry: () => void;
};

function PassphraseField({ label, name, creating }: { label: string; name: string; creating: boolean }) {
	const [visible, setVisible] = useState(false);
	return <div className="passphrase">
		<label htmlFor={name}>{label}</label>
		<div className="password-box">
			<KeyRound size={18} aria-hidden />
			<input id={name} name={name} type={visible ? "text" : "password"} required
				autoComplete={creating ? "new-password" : "current-password"}
				spellCheck={false} autoCapitalize="none"
				placeholder={name === "confirmation" ? "Repeat your passphrase"
					: creating ? "At least " + MIN_PASSPHRASE_LENGTH + " characters" : "Enter your passphrase"} />
			<button type="button" className="icon" aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()}
				aria-pressed={visible} onClick={() => setVisible(!visible)}>
				{visible ? <EyeOff /> : <Eye />}
			</button>
		</div>
	</div>;
}

export function VaultAccess({ mode, onOpen, onDemo, onRetry }: Props) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const creating = mode === "create";

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const fields = new FormData(event.currentTarget);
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
			const session = creating ? await createLocalVault(passphrase) : await unlockLocalVault(passphrase);
			onOpen(session);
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
					<form onSubmit={submit} aria-busy={busy} onInput={() => setError("")}>
						<fieldset disabled={busy}>
							<PassphraseField label="Passphrase" name="passphrase" creating={creating} />
							{creating && <PassphraseField label="Confirm passphrase" name="confirmation" creating />}
						</fieldset>
						{error && <p role="alert" className="error">{error}</p>}
						<button disabled={busy} className="primary" type="submit">
							{busy ? <><LoaderCircle className="spinning" size={18} />{creating ? "Creating vault…" : "Unlocking…"}</>
								: <>{creating ? "Create vault" : "Unlock vault"}<ArrowRight size={18} /></>}
						</button>
					</form>
					<p className="access-note"><LockKeyhole size={15} />{creating
						? "Keep your passphrase safe. There’s no reset, and clearing this site’s data will erase your vault."
						: "Stored on this device only. Your vault locks after 15 minutes of inactivity."}</p>
				</>}
				{mode !== "checking" && mode !== "locked" &&
					<div className="access-demo">
						<button onClick={onDemo} disabled={busy}>Explore the demo <ArrowRight size={16} /></button>
					</div>}
			</div>
		</section>
	</main>;
}
