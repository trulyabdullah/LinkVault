import { policyVersion } from "./eligibility.ts";

export const accountsEnabled = !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const updates = "linkvault-account";
export class AccountError extends Error {
	readonly status: number;
	constructor(status: number) { super("Account request failed"); this.status = status; }
}

export async function accountRequest(body?: Record<string, unknown>) {
	const response = await fetch("/api/linkvault", {
		method: body ? "POST" : "GET", redirect: "error", cache: "no-store", mode: "same-origin",
		headers: { "X-LinkVault": "1", ...(body && { "Content-Type": "application/json" }) },
		...(body && { body: JSON.stringify(body) }),
		signal: AbortSignal.timeout(35_000),
	});
	if (!response.ok) throw new AccountError(response.status);
	return response.json();
}

export function notifyAccountChange() {
	if (!window.BroadcastChannel) return;
	const channel = new BroadcastChannel(updates);
	channel.postMessage("changed");
	channel.close();
}

export function listenForAccountChanges(refresh: () => void) {
	const channel = window.BroadcastChannel ? new BroadcastChannel(updates) : null;
	if (channel) channel.onmessage = refresh;
	const resume = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
	window.addEventListener("pageshow", resume);
	window.addEventListener("online", refresh);
	return () => {
		channel?.close();
		window.removeEventListener("pageshow", resume);
		window.removeEventListener("online", refresh);
	};
}

export async function currentUser(): Promise<{ id: string; email?: string } | null> {
	// Discard older SDK sessions locally, never copy these tokens into the new API.
	const ref = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).hostname.split(".")[0];
	try {
		for (const suffix of ["", "-code-verifier", "-user"]) localStorage.removeItem("sb-" + ref + "-auth-token" + suffix);
	} catch { /* local storage can be disabled */ }
	try {
		const { user } = await accountRequest();
		try {
			if (user) localStorage.setItem("linkvault:offline-owner", user.id);
			else localStorage.removeItem("linkvault:offline-owner");
		} catch { /* optional offline hint */ }
		return user;
	} catch (error) {
		if (error instanceof AccountError && [401,403].includes(error.status)) {
			try { localStorage.removeItem("linkvault:offline-owner"); } catch {}
			return null;
		}
		// This ID can only select encrypted local bytes. The server checks each request.
		const id = localStorage.getItem("linkvault:offline-owner");
		if (id) return { id };
		throw error;
	}
}

export async function signInWithGoogle() {
	const { url } = await accountRequest({ action: "start", eligible: true, terms: policyVersion });
	window.location.assign(url);
}

export async function signOutOfBrowser() {
	await accountRequest({ action: "logout" });
	try { localStorage.removeItem("linkvault:offline-owner"); } catch {}
	notifyAccountChange();
}
