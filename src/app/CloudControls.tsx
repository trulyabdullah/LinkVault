import { useState, type FormEvent } from "react";
import { CloudCheck, CloudOff, CloudUpload, RefreshCw, TriangleAlert } from "lucide-react";
import { CloudVaultError, cloudErrorMessage, commitCloudSnapshot } from "../services/cloudVault";
import type { CloudStore, SyncStatus } from "../services/cloudStore";
import { loadVault, matchesSnapshot, VaultConflictError, type StoredVault } from "../services/vaultStorage";
import type { VaultSession } from "../services/vaultSession";
import { Dialog } from "./dialogs";
import { DownloadBackup } from "./VaultBackups";
import { PassphraseField } from "./PassphraseField";

type CopyProps = {
	identity: { id: string; label: string };
	snapshot: StoredVault;
	openCloud: () => void;
	close: () => void;
};

export function CopyToCloud({ identity, snapshot, openCloud, close }: CopyProps) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [exists, setExists] = useState(false);

	async function copy() {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			if (!matchesSnapshot(await loadVault(), snapshot)) throw new VaultConflictError();
			await commitCloudSnapshot(identity.id, snapshot, null);
			openCloud();
		} catch (reason) {
			if (reason instanceof CloudVaultError && reason.kind === "conflict") setExists(true);
			else setError(reason instanceof VaultConflictError ? reason.message : cloudErrorMessage(reason));
			setBusy(false);
		}
	}

	return <Dialog title={exists ? "Cloud vault already exists" : "Copy to cloud?"} close={() => { if (!busy) close(); }}>
		{exists ? <p>This account already has a vault. Both copies are unchanged. Open the cloud vault to unlock it.</p>
			: <>
				<p>Upload an encrypted copy to <strong>{identity.label}</strong>. Unlock it with your current passphrase on any device.</p>
				<p>Your original stays in this browser. Future edits in the cloud vault sync separately.
					Passphrase and recovery changes apply only to the vault you’re using.</p>
			</>}
		{error && <p role="alert" className="error">{error}</p>}
		<div className="actions">
			<button className="secondary" disabled={busy} onClick={close}>Cancel</button>
			<button className="primary" disabled={busy} onClick={exists ? openCloud : copy}>
				<CloudUpload size={17} /> {busy ? "Uploading…" : exists ? "Open cloud vault" : "Upload and switch"}
			</button>
		</div>
	</Dialog>;
}

export function syncLabel(status: SyncStatus) {
	switch (status.state) {
		case "synced": return "Synced";
		case "pending": return "Saved locally";
		case "syncing": return "Syncing…";
		case "newer": return "Update available";
		case "conflict": return "Sync conflict";
		case "error": return "Check sync";
		case "offline": return status.pending ? "Sync pending" : "Offline";
		default: return "Cloud vault";
	}
}

export function SyncBadge({ status, onClick }: { status: SyncStatus; onClick: () => void }) {
	const Icon = status.state === "offline" ? CloudOff : status.state === "synced" ? CloudCheck
		: status.state === "syncing" || status.state === "pending" ? RefreshCw : TriangleAlert;
	const label = syncLabel(status);
	return <button type="button" className={"sync-badge " + status.state} onClick={onClick}
		aria-label={"Cloud sync · " + label} title={label}>
		<Icon size={17} className={status.state === "syncing" ? "spinning" : ""} />
		<span>{label}</span>
	</button>;
}

type SyncProps = {
	cloud: CloudStore;
	status: SyncStatus;
	snapshot: StoredVault;
	reload: () => void;
	close: () => void;
	onReplaced: (session: VaultSession) => void;
};

export function SyncDialog({ cloud, status, snapshot, reload, close, onReplaced }: SyncProps) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	async function replace(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const fields = new FormData(event.currentTarget);
		setBusy(true);
		try {
			onReplaced(await cloud.useCloudVersion(String(fields.get("cloudPassphrase"))));
		} catch (reason) {
			setError(reason instanceof CloudVaultError || reason instanceof VaultConflictError
				? reason.message : "Couldn’t open the cloud copy. Check its passphrase. Your edits are still on this device.");
			setBusy(false);
		}
	}

	const conflict = status.state === "conflict";
	const reloadNeeded = status.state === "newer" || status.state === "error";
	return <Dialog title={conflict ? "Resolve sync conflict" : "Cloud sync"} close={() => { if (!busy) close(); }}>
		<div className="sync-detail">
			<strong>{syncLabel(status)}</strong>
			{status.updatedAt && <span>Revision {status.revision} · {new Date(status.updatedAt).toLocaleString()}</span>}
		</div>
		<p>{status.message || "Edits sync automatically. LinkVault checks for changes from other devices while the vault is open."}</p>
		{conflict ? <form className="resolve-form" onSubmit={replace} onInput={() => setError("")}>
			<p className="backup-warning">Using the cloud version discards unsynced edits on this device. Download your encrypted copy first to keep them.</p>
			<DownloadBackup snapshot={snapshot} />
			<PassphraseField name="cloudPassphrase" label="Cloud passphrase" />
			{error && <p className="error" role="alert">{error}</p>}
			<div className="actions">
				<button type="button" className="secondary" onClick={close} disabled={busy}>Keep both</button>
				<button className="primary danger" disabled={busy}>{busy ? "Opening…" : "Use cloud version"}</button>
			</div>
		</form> : <div className="actions">
			<button className="secondary" onClick={close}>Close</button>
			{reloadNeeded ? <button className="primary" onClick={reload}>Lock and refresh</button>
				: <button className="primary" disabled={busy || status.state === "syncing"} onClick={async () => {
					setBusy(true);
					try { await cloud.sync(); } finally { setBusy(false); }
				}}><RefreshCw size={16} /> {busy ? "Checking…" : "Sync now"}</button>}
		</div>}
	</Dialog>;
}
