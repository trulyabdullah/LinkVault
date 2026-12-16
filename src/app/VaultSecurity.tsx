import { useState, type FormEvent } from "react";
import {
	changeMasterPassphrase, NoRecoveryKeyError, preparePassphraseReset, prepareRecoveryKey, removeRecoveryKey,
	type PendingRecovery, type VaultSession,
} from "../services/vaultSession";
import { localStore, VaultConflictError, type StoredVault, type VaultStore } from "../services/vaultStorage";
import { CloudVaultError } from "../services/cloudVault";
import { Dialog } from "./dialogs";
import { newPassphraseError, NewPassphraseFields, PassphraseField } from "./PassphraseField";
import { PendingRecoveryDialog } from "./RecoveryKey";

type Props = {
	store: VaultStore;
	close: () => void;
	onUpdated: (session: VaultSession, message: string) => void;
} & (
	| { mode: "passphrase" | "recovery"; current: StoredVault }
	| { mode: "reset"; current: null }
);

export function VaultSecurity({ mode, current, close, onUpdated, store }: Props) {
	const [pending, setPending] = useState<PendingRecovery | null>(null);
	const [removing, setRemoving] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const enabled = !!current?.recoveryWrap;
	const resetting = mode === "reset";
	const changing = mode === "passphrase";
	const title = resetting ? "Reset passphrase" : changing ? "Change passphrase"
		: removing ? "Remove recovery key?" : enabled ? "Manage recovery key" : "Set up recovery key";
	const action = resetting ? "Continue" : changing ? "Change passphrase"
		: removing ? "Remove key" : enabled ? "Replace key" : "Generate key";

	async function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		const fields = new FormData(event.currentTarget);
		const passphrase = String(fields.get("currentPassphrase") ?? "");
		const next = String(fields.get("newPassphrase") ?? "");
		if (mode !== "recovery") {
			const problem = newPassphraseError(fields);
			if (problem) return setError(problem);
		}
		setBusy(true);
		setError("");
		try {
			if (mode === "reset") {
				setPending(await preparePassphraseReset(String(fields.get("recoveryKey")), next, store));
			} else if (mode === "passphrase") {
				onUpdated(await changeMasterPassphrase(current, passphrase, next, store), "Passphrase changed");
			} else if (removing) {
				onUpdated(await removeRecoveryKey(current, passphrase, store), "Recovery key removed");
			} else {
				setPending(await prepareRecoveryKey(current, passphrase, store));
			}
		} catch (reason) {
			if (reason instanceof CloudVaultError || reason instanceof VaultConflictError || reason instanceof NoRecoveryKeyError) setError(reason.message);
			else setError(resetting
				? "Couldn’t recover this vault. Check your recovery key and try again."
				: "Couldn’t update the vault. Check your current passphrase and browser storage. No changes were made.");
		} finally {
			setBusy(false);
		}
	}

	if (pending) return <PendingRecoveryDialog pending={pending} close={close}
		confirmLabel={resetting ? "Reset passphrase" : "Activate key"}
		onActivated={session => onUpdated(session, enabled ? "Recovery key replaced" : "Recovery key activated")} />;

	return <Dialog title={title} close={() => { if (!busy) close(); }}>
		<form onSubmit={submit} onInput={() => setError("")} aria-busy={busy} className="security-form">
			{resetting ? <p>Enter your saved recovery key and choose a new passphrase. You’ll get a replacement key before the reset is complete.</p>
				: changing ? <p>Choose a new passphrase for this vault.{enabled && " Your recovery key will still work."}</p>
				: removing ? <p className="backup-warning">If you forget your passphrase, you’ll lose access to this vault. Your current recovery key will stop working here.</p>
				: enabled ? <p>Your key is active. If you lost it, generate a replacement. The old key will stop working here once you activate the new one.</p>
				: <p>Save a private key so you can reset a forgotten passphrase. You’ll still need your vault or a backup created after setup.</p>}
			<fieldset disabled={busy}>
				{resetting ? <PassphraseField label="Recovery key" name="recoveryKey" recovery />
					: <PassphraseField label="Current passphrase" name="currentPassphrase" />}
				{mode !== "recovery" && <NewPassphraseFields />}
			</fieldset>
			<p className="key-hint">{store !== localStore && "Changes apply to this cloud vault on all devices. "}
				Existing backups keep their original credentials. Download a fresh backup after this change.</p>
			{error && <p role="alert" className="error">{error}</p>}
			<div className="actions">
				{mode === "recovery" && enabled && !removing &&
					<button type="button" className="remove" disabled={busy}
						onClick={() => { setRemoving(true); setError(""); }}>Remove key</button>}
				<button className="secondary" type="button" disabled={busy} onClick={close}>Cancel</button>
				<button className={removing ? "primary danger" : "primary"} disabled={busy}>
					{busy ? "Checking…" : action}
				</button>
			</div>
		</form>
	</Dialog>;
}
