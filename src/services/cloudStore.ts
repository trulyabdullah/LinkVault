import {
	CloudVaultError, cloudErrorMessage, commitCloudSnapshot, getCloudRevision, getCloudVault, updateCloudVault,
	type CloudRevision,
} from "./cloudVault.ts";
import {
	loadCachedVault, matchesSnapshot, sameCredentials, saveCachedVault, VaultConflictError,
	type CachedVault, type StoredVault, type VaultStore,
} from "./vaultStorage.ts";
import { openWithKey, unlockSnapshot, type VaultSession } from "./vaultSession.ts";

export type SyncStatus = {
	state: "ready" | "synced" | "syncing" | "pending" | "offline" | "newer" | "conflict" | "error";
	revision?: number;
	updatedAt?: string;
	pending: boolean;
	message: string;
};

export const initialSync: SyncStatus = { state: "ready", pending: false, message: "" };

const newer = "Another device saved a newer version. Checking for updates…";
const conflict = "Both copies changed. Your unsynced edits are safe on this device.";
const missing = "The cloud copy is missing or older than this device. Your saved copy has been kept.";

// One instance belongs to one account and never receives a passphrase during sync.
// Only encrypted snapshots and non-secret sync metadata enter IndexedDB.
export class CloudStore implements VaultStore {
	readonly ownerId: string;
	private notify: (status: SyncStatus) => void;
	private current: CachedVault | null = null;
	private cached: CachedVault | null = null;
	private loading: Promise<StoredVault | undefined> | undefined;
	private queue = Promise.resolve();
	private status = initialSync;
	private timer: ReturnType<typeof setTimeout> | undefined;

	constructor(ownerId: string, notify: (status: SyncStatus) => void) {
		this.ownerId = ownerId;
		this.notify = notify;
	}

	private report(state: SyncStatus["state"], message = "") {
		const copy = this.current;
		this.status = {
			state, message, pending: !!copy?.pending,
			...(copy && { revision: copy.revision, updatedAt: copy.updatedAt }),
		};
		this.notify(this.status);
	}

	// Serialize acknowledgements and edits. Cross-tab conflicts are also checked
	// in a single IndexedDB transaction and by the remote revision filter.
	private run<T>(operation: () => Promise<T>): Promise<T> {
		const task = this.queue.then(operation);
		this.queue = task.then(() => {}, () => {});
		return task;
	}

	load() {
		// A locked tab can sit open while another device changes credentials.
		// Share concurrent reads, then recheck the revision at unlock time.
		this.loading ??= this.initialize().finally(() => { this.loading = undefined; });
		return this.loading;
	}

	private async initialize() {
		if (!this.current) this.cached = this.current = await loadCachedVault(this.ownerId);
		const cached = this.current;
		if (cached?.pending) {
			this.report("pending", "This device has changes waiting to sync.");
			return cached.snapshot;
		}

		try {
			if (cached) {
				const head = await getCloudRevision(this.ownerId);
				if (head?.revision === cached.revision) {
					this.report("synced");
					return cached.snapshot;
				}
				if (!head || head.revision < cached.revision) throw new CloudVaultError("invalid", missing);
			}
			const remote = await getCloudVault(this.ownerId);
			if (!remote) {
				if (cached) throw new CloudVaultError("invalid", missing);
				return undefined;
			}
			if (cached && remote.revision < cached.revision) throw new CloudVaultError("invalid", missing);
			this.current = { ...remote, pending: false };
			this.report("synced");
			return remote.snapshot;
		} catch (error) {
			if (!cached || !(error instanceof CloudVaultError) || error.kind !== "connection") throw error;
			this.report("offline", "Offline. You’re using the last copy saved on this device.");
			return cached.snapshot;
		}
	}

	private async cache(next: CachedVault) {
		await saveCachedVault(this.ownerId, next, this.cached);
		this.cached = this.current = next;
	}

	// Do not replace a previously verified copy with unchecked server bytes.
	async verified(snapshot: StoredVault) {
		if (!this.current || !matchesSnapshot(snapshot, this.current.snapshot)) throw new VaultConflictError();
		if (this.current !== this.cached) await this.cache(this.current);
		if (this.current.pending) this.schedule();
	}

	private schedule() {
		clearTimeout(this.timer);
		this.timer = setTimeout(() => { void this.sync(); }, 400);
	}

	save(snapshot: StoredVault, expected: StoredVault | null, edit = false) {
		return this.run(async () => {
			if (this.status.state === "error") throw new VaultConflictError();
			if (!matchesSnapshot(this.current?.snapshot, expected)) throw new VaultConflictError();
			if (edit && this.current) {
				await this.cache({ ...this.current, snapshot, pending: true });
				if (this.status.state !== "conflict") {
					this.report("pending", "Saved on this device. Waiting to sync.");
					this.schedule();
				}
				return;
			}

			// Only ordinary edits can queue offline. A reset, restore or credential
			// change must be accepted by the server before the UI confirms it.
			if (this.current?.pending) await this.flush();
			let result: CloudRevision;
			try {
				result = await commitCloudSnapshot(this.ownerId, snapshot, this.current?.revision ?? null);
			} catch (error) {
				if (error instanceof CloudVaultError && error.kind === "conflict") this.report("newer", newer);
				throw error;
			}
			await this.accept(snapshot, result);
		});
	}

	private async accept(snapshot: StoredVault, result: CloudRevision) {
		const next = { ...result, snapshot, pending: false };
		try {
			await this.cache(next);
			this.report("synced");
		} catch {
			// The cloud write has already committed. Never claim it was rolled back.
			this.current = next;
			this.report("error", "Saved to the cloud. This device’s copy couldn’t be updated. Reload before editing.");
		}
	}

	private async flush() {
		const current = this.current;
		if (!current?.pending) return;
		this.report("syncing");
		try {
			let result;
			try {
				result = await updateCloudVault(this.ownerId, current.snapshot, current.revision);
			} catch (error) {
				if (!(error instanceof CloudVaultError) || error.kind !== "conflict") throw error;
				// A dropped response can mean the write succeeded. Compare the exact
				// encrypted bytes before treating it as a competing edit.
				const latest = await getCloudVault(this.ownerId);
				if (!latest || !matchesSnapshot(latest.snapshot, current.snapshot)) throw error;
				result = latest;
			}
			await this.accept(current.snapshot, result);
		} catch (error) {
			if (error instanceof CloudVaultError && error.kind === "conflict") this.report("conflict", conflict);
			else this.report("offline", "Changes saved on this device. " + cloudErrorMessage(error));
			throw error;
		}
	}

	async sync() {
		clearTimeout(this.timer);
		const copy = this.current;
		if (!copy || this.status.state === "conflict" || this.status.state === "error") return;
		if (copy.pending) {
			await this.run(() => this.flush()).catch(() => { /* flush has already reported the failure */ });
			return;
		}
		// Don't block a local edit on a background metadata read.
		try {
			const head = await getCloudRevision(this.ownerId);
			if (copy !== this.current) return;
			if (!head || head.revision < copy.revision) this.report("error", missing);
			else if (head.revision > copy.revision) this.report("newer", newer);
			else this.report("synced");
		} catch (error) {
			if (copy === this.current) this.report("offline", cloudErrorMessage(error));
		}
	}

	// Decrypt and validate outside the write queue. Opening a form or starting an
	// edit during the download cancels adoption of the remote version.
	async pull(session: VaultSession, signal: AbortSignal): Promise<VaultSession | "lock" | null> {
		const copy = this.current;
		if (!copy || copy.pending || !matchesSnapshot(session.snapshot, copy.snapshot)) return null;
		try {
			const remote = await getCloudVault(this.ownerId);
			if (signal.aborted || this.current !== copy) return null;
			if (!remote || remote.revision <= copy.revision) throw new CloudVaultError("invalid", missing);
			if (!sameCredentials(remote.snapshot, session.snapshot)) return "lock";
			const verified = await openWithKey(remote.snapshot, session.vaultKey);
			return await this.run(async () => {
				if (signal.aborted || this.current !== copy) return null;
				await this.cache({ ...remote, pending: false });
				this.report("synced");
				return verified;
			});
		} catch (error) {
			if (!signal.aborted && this.current === copy) {
				if (error instanceof CloudVaultError && error.kind === "connection") this.report("offline", error.message);
				else this.report("error", "Couldn’t verify the new cloud copy. Your saved copy is intact. Download a backup before reloading.");
			}
			return null;
		}
	}

	// Only called after explicit confirmation. A wrong passphrase, invalid
	// snapshot or concurrent local edit leaves the unsent copy intact.
	useCloudVersion(passphrase: string) {
		return this.run(async () => {
			const remote = await getCloudVault(this.ownerId);
			if (!remote || !this.current || remote.revision < this.current.revision) throw new CloudVaultError("invalid", missing);
			const session = await unlockSnapshot(remote.snapshot, passphrase);
			await this.cache({ ...remote, pending: false });
			this.report("synced");
			return session;
		});
	}
}
