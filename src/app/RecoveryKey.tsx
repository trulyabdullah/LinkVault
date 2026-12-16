import { useState } from "react";
import { Copy, Download } from "lucide-react";
import type { PendingRecovery, VaultSession } from "../services/vaultSession";
import { VaultConflictError } from "../services/vaultStorage";
import { CloudVaultError } from "../services/cloudVault";
import { Dialog } from "./dialogs";
import { downloadFile } from "./download";
import "./security.css";

type KeyProps = {
	recoveryKey: string;
	saved: boolean;
	onSaved: (saved: boolean) => void;
	busy: boolean;
};

export function RecoveryKeyCard({ recoveryKey, saved, onSaved, busy }: KeyProps) {
	const [status, setStatus] = useState("");

	async function copy() {
		try {
			await navigator.clipboard.writeText(recoveryKey);
			setStatus("Key copied. Clear your clipboard after saving it.");
		} catch {
			setStatus("Select the key above to copy it manually.");
		}
	}

	function download() {
		try {
			downloadFile(new Blob([recoveryKey], { type: "text/plain" }), "LinkVault-recovery-key.txt");
			setStatus("The text file contains your secret key. Move it somewhere safe.");
		} catch {
			setStatus("Couldn’t download the key. Copy it manually instead.");
		}
	}

	return <div className="key-card">
		<p>Anyone with this key and a copy of your vault can open it. You’ll only see the key once.
			Downloads are plain text. Keep the key separate from your backups.</p>
		<code dir="ltr" translate="no">{recoveryKey}</code>
		<div className="key-buttons">
			<button className="secondary" type="button" onClick={copy} disabled={busy}><Copy size={16} /> Copy key</button>
			<button className="secondary" type="button" onClick={download} disabled={busy}><Download size={16} /> Download key</button>
		</div>
		{status && <p role="status">{status}</p>}
		<label className="key-check">
			<input type="checkbox" checked={saved} disabled={busy} onChange={event => onSaved(event.target.checked)} />
			I saved my recovery key
		</label>
	</div>;
}

type PendingProps = {
	pending: PendingRecovery;
	confirmLabel: string;
	onActivated: (session: VaultSession) => void;
	close: () => void;
};

export function PendingRecoveryDialog({ pending, confirmLabel, onActivated, close }: PendingProps) {
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function activate() {
		if (busy || !saved) return;
		setBusy(true);
		try {
			onActivated(await pending.activate());
		} catch (reason) {
			setError(reason instanceof CloudVaultError || reason instanceof VaultConflictError ? reason.message
				: "Couldn’t save this key. Check browser storage and try again. No changes were made.");
			setBusy(false);
		}
	}

	return <Dialog title="Save your recovery key" close={() => { if (!busy) close(); }}>
		<RecoveryKeyCard recoveryKey={pending.recoveryKey} saved={saved} onSaved={setSaved} busy={busy} />
		<p className="key-hint">The key becomes active when you confirm. Cancel to discard it.</p>
		{error && <p className="error" role="alert">{error}</p>}
		<div className="actions">
			<button className="secondary" disabled={busy} onClick={close}>Cancel</button>
			<button className="primary" disabled={!saved || busy} onClick={activate}>
				{busy ? "Saving…" : confirmLabel}
			</button>
		</div>
	</Dialog>;
}
