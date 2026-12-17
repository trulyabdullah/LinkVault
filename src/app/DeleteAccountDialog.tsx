import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, LoaderCircle, Trash2 } from "lucide-react";
import type { StoredVault } from "../services/vaultStorage";
import {
	beginAccountDeletion,
	DeletionError,
	type VerifiedDeletion,
} from "../services/accountDeletion";
import { Dialog } from "./dialogs";
import { DownloadBackup } from "./VaultBackups";

type Props = {
	accountLabel: string;
	ownerId: string;
	snapshot?: StoredVault;
	pending: boolean;
	close: () => void;
};

export function DeleteAccountDialog({
	ownerId,
	accountLabel,
	snapshot,
	pending,
	close,
}: Props) {
	const [confirmation, setConfirmation] = useState("");
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const confirmed = confirmation === "DELETE";

	async function verify(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy || !confirmed) return;
		setBusy(true);
		setError("");
		try {
			await beginAccountDeletion(ownerId);
		} catch (reason) {
			setError(
				reason instanceof DeletionError
					? reason.message
					: "Couldn’t start verification. Check your connection and browser storage.",
			);
			setBusy(false);
		}
	}

	return (
		<Dialog
			title="Delete account?"
			close={() => {
				if (!busy) close();
			}}
		>
			<form className="backup-preview" onSubmit={verify} aria-busy={busy}>
				<p className="backup-warning">
					<strong>{accountLabel}</strong>
					Deleting this LinkVault account permanently removes its
					cloud vault. This cannot be undone.
				</p>
				<p>
					Your Google account, separate local vault and downloaded
					backups will stay intact. Offline devices may retain
					encrypted copies.
				</p>
				{pending && (
					<p className="backup-warning">
						Unsynced edits on this device will be lost. Save a
						backup before continuing.
					</p>
				)}
				{snapshot ? (
					<DownloadBackup snapshot={snapshot} />
				) : (
					<p>
						If you have a cloud vault, unlock it first to download
						an encrypted backup.
					</p>
				)}
				<label>
					Type DELETE to continue
					<input
						data-focus
						type="text"
						autoComplete="off"
						spellCheck={false}
						disabled={busy}
						value={confirmation}
						onChange={(event) =>
							setConfirmation(event.target.value)
						}
					/>
				</label>
				<p>
					Verify this account with Google. You’ll confirm deletion
					after you return.
				</p>
				{error && (
					<p className="error" role="alert">
						{error}
					</p>
				)}
				<div className="actions">
					<button
						type="button"
						disabled={busy}
						className="secondary"
						onClick={close}
					>
						Cancel
					</button>
					<button
						type="submit"
						className="primary danger"
						disabled={!confirmed || busy}
					>
						{busy ? (
							<>
								<LoaderCircle className="spinning" size={16} />{" "}
								Checking…
							</>
						) : (
							<>
								Verify with Google <ArrowRight size={16} />
							</>
						)}
					</button>
				</div>
			</form>
		</Dialog>
	);
}

type ConfirmProps = {
	verification: VerifiedDeletion;
	accountLabel: string;
	close: () => void;
	onDeleted: (ownerId: string) => Promise<void>;
};

export function ConfirmDeletionDialog({
	verification,
	accountLabel,
	close,
	onDeleted,
}: ConfirmProps) {
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");

	useEffect(() => {
		if (busy || error) return;
		const timer = setTimeout(
			() => {
				verification.cancel();
				setError(
					"Verification expired. Start again from your cloud vault.",
				);
			},
			Math.max(0, verification.expiresAt - Date.now()),
		);
		return () => clearTimeout(timer);
	}, [verification, busy, error]);

	async function removeAccount() {
		if (busy || error) return;
		setBusy(true);
		try {
			await verification.confirm();
		} catch (reason) {
			setError(
				reason instanceof DeletionError
					? reason.message
					: "Couldn’t confirm deletion. Reopen LinkVault to check the account.",
			);
			setBusy(false);
			return;
		}
		await onDeleted(verification.ownerId);
	}

	return (
		<Dialog
			title="Final confirmation"
			close={() => {
				if (!busy) close();
			}}
		>
			<div className="backup-preview">
				<p className="backup-warning">
					<strong>{accountLabel}</strong>
					Permanently delete this LinkVault account and its entire
					cloud vault? You can’t undo this action.
				</p>
				<p>
					This signs you out of LinkVault on all devices. Your Google
					account and separate local vault will stay intact.
				</p>
				{error && (
					<p role="alert" className="error">
						{error}
					</p>
				)}
				<div className="actions">
					<button
						data-focus
						type="button"
						className="secondary"
						onClick={close}
						disabled={busy}
					>
						{error ? "Close" : "Cancel"}
					</button>
					{!error && (
						<button
							type="button"
							className="primary danger"
							onClick={removeAccount}
							disabled={busy}
						>
							{busy ? (
								<>
									<LoaderCircle
										className="spinning"
										size={16}
									/>{" "}
									Deleting…
								</>
							) : (
								<>
									<Trash2 size={16} /> Delete permanently
								</>
							)}
						</button>
					)}
				</div>
			</div>
		</Dialog>
	);
}
