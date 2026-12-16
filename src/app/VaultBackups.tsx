import { useState, type FormEvent } from "react";
import { CheckCircle2, Download, FileUp, LoaderCircle } from "lucide-react";
import { BackupFormatError, createVaultBackup } from "../services/vaultBackup";
import { NoRecoveryKeyError, prepareVaultRestore, type VaultSession } from "../services/vaultSession";
import { localStore, VaultConflictError, type StoredVault, type VaultStore } from "../services/vaultStorage";
import { CloudVaultError } from "../services/cloudVault";
import { Dialog } from "./dialogs";
import { newPassphraseError, NewPassphraseFields, PassphraseField } from "./PassphraseField";
import { RecoveryKeyCard } from "./RecoveryKey";
import { downloadFile } from "./download";
import "./backups.css";

export function DownloadBackup({ snapshot }: { snapshot: StoredVault }) {
	const [failed, setFailed] = useState(false);

	function download() {
		setFailed(false);
		try {
			const file = createVaultBackup(snapshot);
			const timestamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
			downloadFile(file, "LinkVault-" + timestamp + "Z.linkvault");
		} catch {
			setFailed(true);
		}
	}

	return <>
		<button type="button" className="secondary" onClick={download}>
			<Download size={17} /> Download backup
		</button>
		{failed && <p className="error" role="alert">Couldn’t prepare the download. Try again.</p>}
	</>;
}

type Props = {
	store: VaultStore;
	current: StoredVault | null;
	close: () => void;
	onRestored: (session: VaultSession) => void;
};

type Preview = Awaited<ReturnType<typeof prepareVaultRestore>>;

export function RestoreDialog({ current, store, close, onRestored }: Props) {
	const [preview, setPreview] = useState<Preview | null>(null);
	const [useRecovery, setUseRecovery] = useState(false);
	const [saved, setSaved] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function verify(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const fields = new FormData(event.currentTarget);
		const file = fields.get("backup");
		const passphrase = fields.get(useRecovery ? "newPassphrase" : "backupPassphrase");
		if (!(file instanceof File) || typeof passphrase !== "string") return;
		if (useRecovery) {
			const problem = newPassphraseError(fields);
			if (problem) return setError(problem);
		}
		const recoveryKey = useRecovery ? String(fields.get("recoveryKey")) : undefined;
		setBusy(true);
		setSaved(false);
		setError("");
		try {
			setPreview(await prepareVaultRestore(file, passphrase, current, recoveryKey, store));
		} catch (reason) {
			setError(reason instanceof BackupFormatError || reason instanceof NoRecoveryKeyError ? reason.message
				: useRecovery ? "Couldn’t verify the backup. Check the original recovery key or try an undamaged copy."
				: "Couldn’t verify the backup. Check the original passphrase or try an undamaged copy.");
		} finally {
			setBusy(false);
		}
	}

	async function confirmRestore() {
		if (!preview || busy || (preview.recoveryKey && !saved)) return;
		setBusy(true);
		setError("");
		try {
			const session = await preview.restore();
			onRestored(session);
		} catch (reason) {
			setError(reason instanceof CloudVaultError || reason instanceof VaultConflictError ? reason.message
				: "Couldn’t save the backup. Check available browser storage and try again. No changes were made.");
			setBusy(false);
		}
	}

	return <Dialog title="Restore backup" close={() => { if (!busy) close(); }}>
		{preview ? <div className="backup-preview">
			<div className="backup-verified" role="status"><CheckCircle2 size={18} /> Backup verified</div>
			<dl className="backup-counts">
				<div><dt>Bookmarks</dt><dd>{preview.bookmarkCount}</dd></div>
				<div><dt>Folders</dt><dd>{preview.folderCount}</dd></div>
				<div><dt>Tags</dt><dd>{preview.tagCount}</dd></div>
			</dl>
			{current ? <>
				<p className="backup-warning"><strong>{store === localStore ? "This will replace your current vault."
					: "This replaces the cloud vault on all devices."}</strong> Links and edits missing
					from the backup will be lost. Download the current vault first if you want to keep it.</p>
				<DownloadBackup snapshot={current} />
			</> : <p>{store === localStore ? "Restore these bookmarks, folders, tags and site rules in this browser."
				: "Restore this encrypted backup into a new cloud vault for this account."}</p>}
			{preview.recoveryKey ? <>
				<p><strong>Save your new recovery key.</strong> Restoring activates your new passphrase and this key.
					The original file keeps its old credentials.</p>
				<RecoveryKeyCard recoveryKey={preview.recoveryKey} saved={saved} onSaved={setSaved} busy={busy} />
			</> : <p>Use the backup’s passphrase the next time you unlock. {preview.hasRecovery
				? "Its original recovery key will also work." : "This backup has no recovery key."}</p>}
			{error && <p className="error" role="alert">{error}</p>}
			<div className="actions">
				<button className="secondary" disabled={busy} onClick={close}>Cancel</button>
				<button className={current ? "primary danger" : "primary"} disabled={busy || (!!preview.recoveryKey && !saved)} onClick={confirmRestore}>
					{busy ? "Restoring…" : current ? "Replace vault" : "Restore vault"}
				</button>
			</div>
		</div> : <form className="backup-form" onSubmit={verify} onInput={() => setError("")} aria-busy={busy}>
			<p>{useRecovery
				? "Enter the recovery key active when you made this backup. Choose a new passphrase for the restored vault."
				: "Choose a .linkvault file and enter the passphrase used when you saved it. Check the item counts before restoring."}</p>
			<fieldset disabled={busy}>
				<label>Backup file
					<input data-focus type="file" name="backup" accept=".linkvault" required />
				</label>
				{useRecovery ? <>
					<PassphraseField name="recoveryKey" label="Recovery key" recovery />
					<NewPassphraseFields />
				</> : <PassphraseField name="backupPassphrase" label="Backup passphrase" />}
				<button type="button" className="recovery-link" onClick={() => {
					setUseRecovery(!useRecovery);
					setError("");
				}}>{useRecovery ? "Use backup passphrase" : "Use recovery key"}</button>
			</fieldset>
			{error && <p className="error" role="alert">{error}</p>}
			<div className="actions">
				<button className="secondary" type="button" disabled={busy} onClick={close}>Cancel</button>
				<button className="primary" disabled={busy}>
					{busy ? <><LoaderCircle size={16} className="spinning" /> Verifying…</> : <><FileUp size={16} /> Verify backup</>}
				</button>
			</div>
		</form>}
	</Dialog>;
}
