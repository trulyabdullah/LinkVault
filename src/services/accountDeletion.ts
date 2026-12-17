import type { SupabaseClient } from "@supabase/supabase-js";
import {
	createVerificationClient, finishGoogleSignIn, getAccountClient, signOutOfBrowser, verificationKey,
} from "./account.ts";
import { deleteCachedVault } from "./vaultStorage.ts";

const pendingKey = "linkvault:delete:pending";
const expired = "Verification expired. Start again from your cloud vault.";
const wrongAccount = "Google verification didn’t match this account. Nothing was deleted.";

type Ticket = {
	ownerId: string;
	challenge: { previousSession: string; issuedAt: number; signature: string };
	expiresAt: number;
};

export class DeletionError extends Error {}

function isTicket(value: unknown): value is Ticket {
	if (!value || typeof value !== "object") return false;
	const ticket = value as Partial<Ticket>;
	return typeof ticket.ownerId === "string" && typeof ticket.expiresAt === "number"
		&& typeof ticket.challenge?.previousSession === "string"
		&& typeof ticket.challenge.signature === "string" && typeof ticket.challenge.issuedAt === "number";
}

async function requireSession(client: SupabaseClient, ownerId: string) {
	const { data, error } = await client.auth.getSession();
	if (error || data.session?.user.id !== ownerId) throw new DeletionError(wrongAccount);
	return data.session;
}

async function callDeletion(client: SupabaseClient, ownerId: string, ticket?: Ticket) {
	const session = await requireSession(client, ownerId);
	const { data, error } = await client.functions.invoke("delete-account", {
		headers: { Authorization: "Bearer " + session.access_token },
		body: ticket ? { action: "delete", confirmation: "DELETE", challenge: ticket.challenge } : { action: "prepare" },
		signal: AbortSignal.timeout(35_000),
	});
	if (error) {
		const status = error.context?.status;
		if (status === 401 || status === 403) throw new DeletionError("Couldn’t verify your session. Sign in again and restart deletion.");
		if (!ticket) throw new DeletionError("Account deletion is unavailable. Check your connection and try again later.");
		throw new DeletionError("Couldn’t confirm deletion. Your local data is intact. Reopen LinkVault to check the account. You may need to sign in again.");
	}
	if (data?.ownerId !== ownerId) throw new DeletionError("Unexpected server response. Reopen LinkVault to check the account.");
	return data;
}

function clearRedirect() {
	sessionStorage.removeItem(pendingKey);
	for (const key of Object.keys(sessionStorage)) {
		if (key.startsWith(verificationKey)) sessionStorage.removeItem(key);
	}
}

export async function beginAccountDeletion(ownerId: string) {
	const ticket = await callDeletion(getAccountClient(), ownerId);
	if (!isTicket(ticket) || ticket.expiresAt <= Date.now()) throw new DeletionError(expired);
	clearRedirect();
	try {
		sessionStorage.setItem(pendingKey, JSON.stringify(ticket));
		const client = createVerificationClient();
		const { data, error } = await client.auth.signInWithOAuth({
			provider: "google",
			options: {
				redirectTo: window.location.origin + "/",
				queryParams: { prompt: "select_account" },
				skipBrowserRedirect: true,
			},
		}).finally(() => client.auth.dispose());
		if (error || !data.url || !Object.keys(sessionStorage).some(key => key.startsWith(verificationKey))) throw new Error();
		await requireSession(getAccountClient(), ownerId);
		window.location.assign(data.url);
	} catch {
		clearRedirect();
		throw new DeletionError("Couldn’t start verification. Allow browser storage and try again.");
	}
}

async function discardVerification(client: SupabaseClient) {
	// The isolated client keeps tokens in memory. Cancellation never signs out
	// the original account, even if a different Google account was selected.
	await client.auth.signOut({ scope: "local" }).finally(() => client.auth.dispose()).catch(() => {});
}

export type VerifiedDeletion = {
	ownerId: string;
	expiresAt: number;
	cancel: () => void;
	confirm: () => Promise<void>;
};

// Consume the ticket once per navigation. A refresh or unrelated sign-in can
// never resubmit a deletion. React development mode can mount the effect twice.
let finishing: Promise<VerifiedDeletion | null> | undefined;
export function finishAccountRedirect() {
	finishing ??= finishRedirect().finally(() => { finishing = undefined; });
	return finishing;
}

async function finishRedirect(): Promise<VerifiedDeletion | null> {
	let raw: string | null = null;
	try { raw = sessionStorage.getItem(pendingKey); }
	catch { /* Ordinary sign-in may still have localStorage. */ }
	if (!raw) {
		await finishGoogleSignIn();
		return null;
	}
	sessionStorage.removeItem(pendingKey);
	const client = createVerificationClient();
	try {
		const callback = finishGoogleSignIn(client);
		if (!callback) {
			await client.auth.dispose();
			return null;
		}
		await callback;
		const ticket: unknown = JSON.parse(raw);
		if (!isTicket(ticket) || Date.now() >= ticket.expiresAt) throw new DeletionError(expired);
		await requireSession(client, ticket.ownerId);
		await requireSession(getAccountClient(), ticket.ownerId);
		let consumed = false;
		return {
			ownerId: ticket.ownerId, expiresAt: ticket.expiresAt,
			cancel() {
				if (consumed) return;
				consumed = true;
				void discardVerification(client);
			},
			async confirm() {
				if (consumed || Date.now() >= ticket.expiresAt) throw new DeletionError(expired);
				consumed = true;
				try {
					await requireSession(getAccountClient(), ticket.ownerId);
					const result = await callDeletion(client, ticket.ownerId, ticket);
					if (result.deleted !== true) throw new DeletionError("Deletion wasn’t confirmed. Reopen LinkVault to check the account.");
				} finally {
					void discardVerification(client);
				}
			},
		};
	} catch (error) {
		void discardVerification(client);
		throw error instanceof DeletionError ? error : new DeletionError("Verification was cancelled or failed. Nothing was deleted.");
	} finally {
		clearRedirect();
	}
}

// Called only after the server has acknowledged the matching account ID.
// Report partial cleanup separately. A failed local operation cannot undo the deletion.
export async function cleanUpDeletedAccount(ownerId: string) {
	let complete = true;
	try { localStorage.removeItem("linkvault:cloud:" + ownerId); }
	catch { complete = false; }
	try { await deleteCachedVault(ownerId); }
	catch { complete = false; }
	try {
		const { data, error } = await getAccountClient().auth.getSession();
		if (error) complete = false;
		if (data.session?.user.id === ownerId) await signOutOfBrowser();
	} catch { complete = false; }
	return complete;
}
