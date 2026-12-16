import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const projectUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
export const accountsEnabled = !!(projectUrl || publishableKey);

let client: SupabaseClient | undefined;

// Only call from the browser. The exported site has no server-side auth routes.
export function getAccountClient() {
	if (client) return client;
	if (!projectUrl || !publishableKey) throw new Error("Incomplete Supabase configuration.");
	const url = new URL(projectUrl);
	if (url.protocol !== "https:" || url.origin + "/" !== url.href) {
		throw new Error("Use the HTTPS project URL from Supabase.");
	}
	client = createClient(url.origin, publishableKey, {
		auth: {
			flowType: "pkce",
			detectSessionInUrl: false,
			autoRefreshToken: true,
			persistSession: true,
		},
	});
	return client;
}

export async function signInWithGoogle() {
	const { error } = await getAccountClient().auth.signInWithOAuth({
		provider: "google",
		options: { redirectTo: window.location.origin + "/" },
	});
	if (error) throw error;
}

export async function signOutOfBrowser() {
	const { error } = await getAccountClient().auth.signOut({ scope: "local" });
	if (error) throw error;
}

// React development mode can re-run the effect. Exchange a one-time code only once.
let callback: Promise<void> | undefined;

export function finishGoogleSignIn() {
	if (callback) return callback;
	const url = new URL(window.location.href);
	const fragment = new URLSearchParams(url.hash.slice(1));
	const code = url.searchParams.get("code");
	const failed = url.searchParams.has("error") || fragment.has("error");
	if (!code && !failed) return;
	// Remove callback parameters immediately, including any untrusted error text.
	window.history.replaceState(window.history.state, "", url.pathname);
	callback = exchangeCode(failed ? null : code);
	return callback;
}

async function exchangeCode(code: string | null) {
	if (!code) throw new Error("Sign-in was cancelled.");
	const { error } = await getAccountClient().auth.exchangeCodeForSession(code);
	if (error) throw error;
}
