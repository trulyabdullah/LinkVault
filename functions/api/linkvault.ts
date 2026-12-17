import { policyVersion } from "../../src/services/eligibility.ts";

type Settings = {
	NEXT_PUBLIC_SUPABASE_URL?: string;
	NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?: string;
};
type Tokens = { access_token: string; refresh_token: string; user: { id: string; email?: string } };
const maxBody = 24 * 1024 * 1024;

async function readBody(request: Request) {
	if (!request.body || Number(request.headers.get("content-length")) > maxBody) return null;
	const reader = request.body.getReader();
	const decoder = new TextDecoder();
	let size = 0, text = "";
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > maxBody) { void reader.cancel(); return null; }
		text += decoder.decode(value, { stream: true });
	}
	try { return JSON.parse(text + decoder.decode()); } catch { return null; }
}

function base64url(bytes: Uint8Array) {
	return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function readCookie(request: Request, key: string) {
	const prefix = "__Host-lv-" + key + "=";
	return request.headers.get("cookie")?.split(/;\s*/).find(s => s.startsWith(prefix))?.slice(prefix.length) ?? "";
}

// Only a small, fixed set of operations is exposed. No arbitrary upstream URL,
// headers, redirect target, SQL filter or admin key ever comes from the browser.
export async function handleAccount(request: Request, env: Settings, send: typeof fetch = fetch): Promise<Response> {
	const headers = new Headers({ "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" });
	const respond = (data: object, status = 200) => Response.json(data, { headers, status });
	const fail = (status: number) => respond({ error: true }, status);
	const origin = new URL(request.url).origin;
	const mutating = request.method === "POST";
	if (!mutating && request.method !== "GET") return fail(405);
	if (request.headers.get("x-linkvault") !== "1" ||
		(request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin") ||
		(mutating && (request.headers.get("origin") !== origin || request.headers.get("content-type") !== "application/json"))) {
		return fail(403);
	}
	const setCookie = (key: string, value: string, age?: number) => {
		if (!/^[A-Za-z0-9._~-]*$/.test(value) || value.length > 3900) throw new Error("Invalid cookie");
		headers.append("Set-Cookie", "__Host-lv-" + key + "=" + value + "; Path=/; Secure; HttpOnly; SameSite=Lax" +
			(!value ? "; Max-Age=0" : age ? "; Max-Age=" + age : ""));
	};
	const clear = () => { for (const key of ["access", "refresh", "verify", "flow"]) setCookie(key, ""); };
	try {
		const input = mutating ? await readBody(request) : { action: "session" };
		if (!input || typeof input.action !== "string") return fail(400);
		const { action } = input;
		const publicKey = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
		const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL?.trim() ?? "");
		if (url.protocol !== "https:" || url.href !== url.origin + "/" || !publicKey?.startsWith("sb_publishable_")) return fail(503);
		const api = async (path: string, token = "", body?: object, method = body ? "POST" : "GET") => {
			// Pages rejects redirect: "error" without a compatibility flag. Stop at the
			// first response so credentials can never be forwarded to a redirect target.
			const response = await send(url.origin + path, {
				method, redirect: "manual", signal: AbortSignal.timeout(25_000),
				headers: {
					apikey: publicKey, "Content-Type": "application/json",
					...(token && { Authorization: "Bearer " + token }),
					...(path.startsWith("/rest/") && { Prefer: "return=representation" }),
				},
				...(body && { body: JSON.stringify(body) }),
			});
			if (response.status >= 300 && response.status < 400) throw new Error("Unexpected Supabase redirect");
			return response;
		};
		const install = (tokens: Tokens) => {
			if (!tokens.access_token || !tokens.refresh_token || !tokens.user?.id) throw new Error("Missing session");
			setCookie("access", tokens.access_token);
			setCookie("refresh", tokens.refresh_token);
		};
		const start = async (purpose: string) => {
			const verifier = base64url(crypto.getRandomValues(new Uint8Array(48)));
			const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
			setCookie("flow", purpose + "." + verifier, 300);
			const target = new URL("/auth/v1/authorize", url);
			target.search = new URLSearchParams({ provider: "google", redirect_to: origin + "/",
				code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: "s256",
				...(purpose === "delete" && { prompt: "select_account" }) }).toString();
			return target.href;
		};
		if (action === "start") {
			if (input.eligible !== true || input.terms !== policyVersion) return fail(403);
			return respond({ url: await start("login") });
		}
		const verification = readCookie(request, "verify");
		async function discard(token: string) {
			if (token) await api("/auth/v1/logout?scope=local", token, {}).catch(() => {});
			setCookie("verify", "");
		}
		if (action === "cancel") {
			setCookie("flow", "");
			await discard(verification);
			return respond({});
		}
		if (action === "callback") {
			const [purpose, verifier] = readCookie(request, "flow").split(".");
			setCookie("flow", "");
			if (!verifier || !["login", "delete"].includes(purpose ?? "") || typeof input.code !== "string" ||
				!input.code || input.code.length > 1024) return fail(400);
			const exchange = await api("/auth/v1/token?grant_type=pkce", "", { auth_code: input.code, code_verifier: verifier });
			if (!exchange.ok) return fail(401);
			const tokens: Tokens = await exchange.json();
			if (purpose === "login") {
				install(tokens);
				return respond({ signedIn: true });
			}
			const primary = readCookie(request, "access");
			const current = primary ? await api("/auth/v1/user", primary) : null;
			if (!current?.ok || (await current.json()).id !== tokens.user.id) {
				await discard(tokens.access_token);
				return fail(409);
			}
			setCookie("verify", tokens.access_token, 300);
			return respond({ ownerId: tokens.user.id });
		}

		let token = readCookie(request, "access");
		const refresh = readCookie(request, "refresh");
		if (action === "logout") {
			if (token) {
				const result = await api("/auth/v1/logout?scope=local", token, {});
				if (!result.ok && ![401,403,404].includes(result.status)) return fail(502);
			}
			clear();
			return respond({});
		}
		if (!token && !refresh) return action === "session" ? respond({ user: null }) : fail(401);
		let auth = token ? await api("/auth/v1/user", token) : null;
		if ((!auth || auth.status === 401 || auth.status === 403) && refresh) {
			const renewed = await api("/auth/v1/token?grant_type=refresh_token", "", { refresh_token: refresh });
			if (!renewed.ok) {
				if (renewed.status >= 500 || renewed.status === 429) return fail(503);
				clear();
				return fail(401);
			}
			const tokens: Tokens = await renewed.json();
			install(tokens);
			token = tokens.access_token;
			auth = await api("/auth/v1/user", token);
		}
		if (!auth?.ok) return fail(auth && auth.status >= 500 ? 503 : 401);
		const user = await auth.json();
		if (typeof user.id !== "string" || !/^[a-f0-9-]{36}$/i.test(user.id)) return fail(401);
		if (action === "session") return respond({ user: { id: user.id, email: user.email } });
		if (input.ownerId !== user.id) return fail(403);
		if (action === "prepare") {
			const response = await api("/functions/v1/delete-account", token, { action: "prepare" });
			if (!response.ok) return fail(response.status);
			const ticket = await response.json();
			if (ticket.ownerId !== user.id) return fail(403);
			return respond({ ownerId: user.id, challenge: ticket.challenge, expiresAt: ticket.expiresAt, url: await start("delete") });
		}
		if (action === "delete") {
			if (!verification || input.confirmation !== "DELETE" || !input.challenge) return fail(403);
			const verified = await api("/auth/v1/user", verification);
			if (!verified.ok || (await verified.json()).id !== user.id) return fail(403);
			const result = await api("/functions/v1/delete-account", verification,
				{ action: "delete", challenge: input.challenge, confirmation: "DELETE" });
			setCookie("verify", "");
			if (!result.ok) return fail(result.status);
			const receipt = await result.json();
			if (receipt.deleted !== true || receipt.ownerId !== user.id) return fail(502);
			clear();
			return respond({ deleted: true, ownerId: user.id });
		}

		if (!["head", "read", "create", "update"].includes(action)) return fail(400);
		const query = new URLSearchParams({ select: "owner_id,revision,updated_at" + (action === "read" ? ",encrypted_snapshot" : "") });
		if (action !== "create") query.set("owner_id", "eq." + user.id);
		if (action === "update") {
			if (!Number.isSafeInteger(input.revision) || input.revision < 1) return fail(400);
			query.set("revision", "eq." + input.revision);
		}
		const writing = action === "create" || action === "update";
		if (writing && (typeof input.snapshot !== "string" || !/^\\x[0-9a-f]+$/.test(input.snapshot))) return fail(400);
		const result = await api("/rest/v1/vaults?" + query, token,
			writing ? { encrypted_snapshot: input.snapshot } : undefined,
			action === "create" ? "POST" : action === "update" ? "PATCH" : "GET");
		if (!result.ok) return fail(result.status);
		const rows = await result.json();
		if (!Array.isArray(rows) || rows.length > 1) return fail(502);
		return respond({ row: rows[0] ?? null });
	} catch {
		return fail(503);
	}
}

export function onRequest({ request, env }: { request: Request; env: Settings }) {
	return handleAccount(request, env);
}
