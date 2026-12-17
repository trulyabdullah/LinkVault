import { cleanPreviews } from "./previews.ts";
import { AccountError, accountRequest, notifyAccountChange } from "./account.ts";
import { deleteCachedVault } from "./vaultStorage.ts";

const pendingKey = "linkvault:delete:pending";
const expired = "Verification expired. Start again from your cloud vault.";
const wrongAccount = "Google verification didn’t match this account. Nothing was deleted.";
export class DeletionError extends Error {}

export async function beginAccountDeletion(ownerId: string) {
	try {
		const { url, ...ticket } = await accountRequest({ action: "prepare", ownerId });
		if (ticket.ownerId !== ownerId || !ticket.challenge || !Number.isFinite(ticket.expiresAt)) throw new Error();
		sessionStorage.setItem(pendingKey, JSON.stringify(ticket));
		window.location.assign(url);
	} catch {
		throw new DeletionError("Account deletion is unavailable. Check your connection and try again later.");
	}
}

function discardVerification() {
	void accountRequest({ action: "cancel" }).catch(() => {});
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
	const url = new URL(window.location.href);
	const code = url.searchParams.get("code");
	const failed = url.searchParams.has("error") || new URLSearchParams(url.hash.slice(1)).has("error");
	if (code || failed) window.history.replaceState(window.history.state, "", url.pathname + "#login");
	let raw: string | null = null;
	try {
		raw = sessionStorage.getItem(pendingKey);
		sessionStorage.removeItem(pendingKey);
	} catch { /* Sign-in uses cookies. Verification also requires a ticket. */ }
	if (!code && !failed) return null;
	try {
		if (!code || failed) throw new Error();
		const result = await accountRequest({ action: "callback", code });
		if (result.signedIn) {
			notifyAccountChange();
			return null;
		}
		if (!raw) throw new DeletionError(expired);
		const { ownerId, expiresAt, challenge } = JSON.parse(raw);
		if (result.ownerId !== ownerId) throw new DeletionError(wrongAccount);
		if (!Number.isFinite(expiresAt) || Date.now() >= expiresAt || !challenge) throw new DeletionError(expired);
		let consumed = false;
		return {
			ownerId, expiresAt,
			cancel() {
				if (!consumed) discardVerification();
				consumed = true;
			},
			async confirm() {
				if (consumed || Date.now() >= expiresAt) throw new DeletionError(expired);
				consumed = true;
				try {
					const receipt = await accountRequest({ action: "delete", ownerId, challenge, confirmation: "DELETE" });
					if (receipt.deleted !== true || receipt.ownerId !== ownerId) throw new Error();
				} catch {
					discardVerification();
					throw new DeletionError("Couldn’t confirm deletion. Your local data is intact. Reopen LinkVault to check the account. You may need to sign in again.");
				}
			},
		};
	} catch (error) {
		discardVerification();
		if (!raw) throw error;
		if (error instanceof AccountError && error.status === 409) throw new DeletionError(wrongAccount);
		throw error instanceof DeletionError ? error : new DeletionError("Verification was cancelled or failed. Nothing was deleted.");
	}
}

export async function cleanUpDeletedAccount(ownerId: string) {
	notifyAccountChange();
	let complete = true;
	try {
		localStorage.removeItem("linkvault:cloud:" + ownerId);
		if (localStorage.getItem("linkvault:offline-owner") === ownerId) localStorage.removeItem("linkvault:offline-owner");
	} catch { complete = false; }
	try { await cleanPreviews(ownerId); } catch { complete = false; }
	try { await deleteCachedVault(ownerId); } catch { complete = false; }
	return complete;
}
