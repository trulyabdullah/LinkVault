import { getAccountClient } from "./account.ts";
import { createVaultBackup, readVaultBackup } from "./vaultBackup.ts";
import { matchesSnapshot, type StoredVault } from "./vaultStorage.ts";

export type CloudRevision = {
	revision: number;
	updatedAt: string;
};

export type CloudVault = CloudRevision & { snapshot: StoredVault };

export class CloudVaultError extends Error {
	readonly kind: "account" | "connection" | "conflict" | "invalid" | "request";

	constructor(kind: CloudVaultError["kind"], message: string) {
		super(message);
		this.kind = kind;
	}
}

export function cloudErrorMessage(error: unknown) {
	return error instanceof CloudVaultError ? error.message : "Couldn’t reach the cloud vault. Please try again.";
}

const fields = "owner_id,revision,updated_at";
const accountError = () => new CloudVaultError("account", "Sign in to the same account again to access this cloud vault.");
const invalid = () => new CloudVaultError("invalid", "This cloud vault is damaged or uses an unsupported format.");
const conflict = () => new CloudVaultError("conflict", "The cloud vault has changed. Open the latest version before saving.");

// Pin each request to its initiating account even if a different user signs in
// while the client is preparing the request. Postgres enforces ownership via RLS.
async function access(ownerId: string) {
	const client = getAccountClient();
	const { data, error } = await client.auth.getSession();
	if (error || !data.session || data.session.user.id !== ownerId) throw accountError();
	return { table: client.from("vaults"), authorization: "Bearer " + data.session.access_token };
}

function checkError(error: { code: string } | null, status: number) {
	if (!error) return;
	if (error.code === "23505") throw conflict();
	if (status === 401 || status === 403) throw accountError();
	if (!status || status >= 500 || status === 408 || status === 429) {
		throw new CloudVaultError("connection", "Can’t reach the cloud right now. Check your connection and retry.");
	}
	throw new CloudVaultError("request", "Supabase couldn’t save or load this vault. Check the project and its permissions.");
}

function readRevision(row: Record<string, unknown>, ownerId: string): CloudRevision {
	if (row.owner_id !== ownerId) throw accountError();
	if (typeof row.revision !== "number" || !Number.isSafeInteger(row.revision) || row.revision < 1 ||
		typeof row.updated_at !== "string" || !Number.isFinite(Date.parse(row.updated_at))) throw invalid();
	return { revision: row.revision, updatedAt: row.updated_at };
}

// PostgREST transports PostgreSQL bytea as \x followed by hexadecimal bytes.
// Use the exact backup format so both passphrase and recovery wrappers travel together.
const hex = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, "0"));

export async function encodeSnapshot(snapshot: StoredVault) {
	const bytes = new Uint8Array(await createVaultBackup(snapshot).arrayBuffer());
	let value = "\\x";
	for (let i = 0; i < bytes.length; i += 8192) {
		value += Array.from(bytes.subarray(i, i + 8192), byte => hex[byte]).join("");
	}
	return value;
}

export async function decodeSnapshot(value: unknown) {
	if (typeof value !== "string" || !value.startsWith("\\x") || value.length % 2 ||
		/[^0-9a-f]/i.test(value.slice(2))) throw invalid();
	const bytes = new Uint8Array(value.length / 2 - 1);
	for (let i = 0; i < bytes.length; i++) {
		bytes[i] = Number.parseInt(value.slice(i * 2 + 2, i * 2 + 4), 16);
	}
	try {
		return await readVaultBackup(new Blob([bytes]));
	} catch {
		throw invalid();
	}
}

export async function getCloudRevision(ownerId: string): Promise<CloudRevision | null> {
	const { table, authorization } = await access(ownerId);
	const { data, error, status } = await table.select(fields).eq("owner_id", ownerId)
		.setHeader("Authorization", authorization).abortSignal(AbortSignal.timeout(15000)).maybeSingle();
	checkError(error, status);
	return data ? readRevision(data, ownerId) : null;
}

export async function getCloudVault(ownerId: string): Promise<CloudVault | null> {
	const { table, authorization } = await access(ownerId);
	const { data, error, status } = await table.select("owner_id,revision,updated_at,encrypted_snapshot")
		.eq("owner_id", ownerId).setHeader("Authorization", authorization)
		.abortSignal(AbortSignal.timeout(20000)).maybeSingle();
	checkError(error, status);
	if (!data) return null;
	return { ...readRevision(data, ownerId), snapshot: await decodeSnapshot(data.encrypted_snapshot) };
}

export async function createCloudVault(ownerId: string, snapshot: StoredVault): Promise<CloudRevision> {
	const encrypted_snapshot = await encodeSnapshot(snapshot);
	const { table, authorization } = await access(ownerId);
	// Never upsert. An account may already have a vault on a different device.
	const { data, error, status } = await table.insert({ encrypted_snapshot }).select(fields)
		.setHeader("Authorization", authorization).abortSignal(AbortSignal.timeout(20000)).maybeSingle();
	checkError(error, status);
	if (!data) throw conflict();
	const result = readRevision(data, ownerId);
	if (result.revision !== 1) throw invalid();
	return result;
}

export async function updateCloudVault(
	ownerId: string, snapshot: StoredVault, expectedRevision: number,
): Promise<CloudRevision> {
	if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1) throw invalid();
	const encrypted_snapshot = await encodeSnapshot(snapshot);
	const { table, authorization } = await access(ownerId);
	// Compare and update in one statement. The trigger advances the revision.
	const { data, error, status } = await table.update({ encrypted_snapshot })
		.eq("owner_id", ownerId).eq("revision", expectedRevision).select(fields)
		.setHeader("Authorization", authorization).abortSignal(AbortSignal.timeout(20000)).maybeSingle();
	checkError(error, status);
	if (!data) throw conflict();
	const result = readRevision(data, ownerId);
	if (result.revision !== expectedRevision + 1) throw invalid();
	return result;
}

// Creation, restores and credential changes have no offline queue. If the
// acknowledgement was lost, verify the exact write before reporting success.
export async function commitCloudSnapshot(
	ownerId: string, snapshot: StoredVault, expectedRevision: number | null,
): Promise<CloudRevision> {
	try {
		return expectedRevision === null
			? await createCloudVault(ownerId, snapshot)
			: await updateCloudVault(ownerId, snapshot, expectedRevision);
	} catch (error) {
		if (!(error instanceof CloudVaultError) || error.kind !== "connection") throw error;
		let latest;
		try {
			latest = await getCloudVault(ownerId);
		} catch {
			throw new CloudVaultError("connection", "Couldn’t confirm the save. Keep both old and new credentials. Reconnect and reopen the cloud vault to check before retrying.");
		}
		if (latest && latest.revision === (expectedRevision ?? 0) + 1 && matchesSnapshot(latest.snapshot, snapshot)) {
			return { revision: latest.revision, updatedAt: latest.updatedAt };
		}
		if ((latest?.revision ?? null) !== expectedRevision) throw conflict();
		throw error;
	}
}
