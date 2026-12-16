import { useEffect, useState, type FormEvent } from "react";
import { CheckCircle2, Download, FileUp, LoaderCircle } from "lucide-react";
import { BackupFormatError, createVaultBackup } from "../services/vaultBackup";
import { prepareVaultRestore, type VaultSession } from "../services/vaultSession";
import { VaultConflictError, type StoredVault } from "../services/vaultStorage";
import { Dialog } from "./dialogs";
import { PassphraseField } from "./PassphraseField";
import "./backups.css";

export function DownloadBackup({ snapshot }: { snapshot: StoredVault }) {
	const [failed, setFailed] = useState(false);

	function download() {
		setFailed(false);
		try {
			const file = createVaultBackup(snapshot);
			const link = document.createElement("a");
			const timestamp = new Date().toISOString().slice(0, 19).replaceAll(":", "-");
			link.download = "LinkVault-" + timestamp + "Z.linkvault";
			const url = URL.createObjectURL(file);
			try {
				link.href = url;
				document.body.append(link);
				link.click();
			} finally {
				link.remove();
				// Let the browser start reading the file before releasing the URL.
				window.setTimeout(() => URL.revokeObjectURL(url), 1000);
			}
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
	current: StoredVault | null;
	close: () => void;
	onRestored: (session: VaultSession) => void;
};

type Preview = Awaited<ReturnType<typeof prepareVaultRestore>>;

export function RestoreDialog({ current, close, onRestored }: Props) {
	const [preview, setPreview] = useState<Preview | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	// The create screen has no open session timer. Expire its verified key too.
	useEffect(() => {
		if (!preview || busy) return;
		const timer = window.setTimeout(() => {
			setPreview(null);
			setError("The preview expired. Verify your backup again.");
		}, 15 * 60 * 1000);
		return () => window.clearTimeout(timer);
	}, [preview, busy]);

	async function verify(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const fields = new FormData(event.currentTarget);
		const file = fields.get("backup");
		const passphrase = fields.get("backupPassphrase");
		if (!(file instanceof File) || typeof passphrase !== "string") return;
		setBusy(true);
		setError("");
		try {
			setPreview(await prepareVaultRestore(file, passphrase, current));
		} catch (reason) {
			setError(reason instanceof BackupFormatError ? reason.message
				: "Couldn’t verify the backup. Check the original passphrase or try an undamaged copy.");
		} finally {
			setBusy(false);
		}
	}

	async function confirmRestore() {
		if (!preview || busy) return;
		setBusy(true);
		setError("");
		try {
			const session = await preview.restore();
			onRestored(session);
		} catch (reason) {
			setError(reason instanceof VaultConflictError ? reason.message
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
				<p className="backup-warning"><strong>This will replace your current vault.</strong> Links and edits missing
					from the backup will be lost. Download the current vault first if you want to keep it.</p>
				<DownloadBackup snapshot={current} />
			</> : <p>Restore these bookmarks, folders, tags and site rules in this browser.</p>}
			<p>Use the backup’s passphrase the next time you unlock.</p>
			{error && <p className="error" role="alert">{error}</p>}
			<div className="actions">
				<button className="secondary" disabled={busy} onClick={close}>Cancel</button>
				<button className={current ? "primary danger" : "primary"} disabled={busy} onClick={confirmRestore}>
					{busy ? "Restoring…" : current ? "Replace vault" : "Restore vault"}
				</button>
			</div>
		</div> : <form className="backup-form" onSubmit={verify} onInput={() => setError("")} aria-busy={busy}>
			<p>Choose a .linkvault file and enter the passphrase used when you saved it. Check the item counts before restoring.</p>
			<fieldset disabled={busy}>
				<label>Backup file
					<input data-focus type="file" name="backup" accept=".linkvault" required />
				</label>
				<PassphraseField name="backupPassphrase" label="Backup passphrase" />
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
