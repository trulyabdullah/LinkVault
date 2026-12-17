// The Auth server validates both sessions. Only the second, fresh Google
// session can redeem a short-lived challenge issued to the original one.
type Config = { url: string; publicKey: string; adminKey: string };
type Session = { userId: string; sessionId: string; oauthAt: number };
type Challenge = { previousSession: string; issuedAt: number; signature: string };

const lifetime = 5 * 60;
const encoder = new TextEncoder();
const headers = {
	"Access-Control-Allow-Origin": "*",
	"Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
	"Access-Control-Allow-Methods": "POST, OPTIONS",
	"Cache-Control": "no-store",
};
const json = (data: object, status = 200) => Response.json(data, { status, headers });

function fromBase64Url(value: string) {
	return Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
}

async function authenticate(config: Config, auth: string, request: typeof fetch): Promise<Session | null> {
	if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(auth)) return null;
	const result = await request(config.url + "/auth/v1/user", {
		headers: { apikey: config.publicKey, Authorization: auth },
		signal: AbortSignal.timeout(8000), redirect: "error",
	});
	if (!result.ok) return null;
	const user = await result.json();
	// Read claims only after GoTrue has authenticated this exact bearer token.
	const claims = JSON.parse(new TextDecoder().decode(fromBase64Url(auth.split(".")[1]!)));
	if (typeof user?.id !== "string" || !/^[0-9a-f-]{36}$/i.test(user.id) ||
		claims.sub !== user.id || claims.role !== "authenticated" || user.is_anonymous ||
		typeof claims.session_id !== "string" || !claims.session_id || user.app_metadata?.provider !== "google") {
		return null;
	}
	const oauth = claims.amr?.find((entry: { method: string }) => entry.method === "oauth");
	return {
		userId: user.id, sessionId: claims.session_id,
		oauthAt: Number.isSafeInteger(oauth?.timestamp) ? oauth.timestamp : 0,
	};
}

// No database table is required. Bind the ticket to this project, identity,
// original session and server time. A rotated server key invalidates old tickets.
function message(config: Config, id: string, previousSession: string, issuedAt: number) {
	return encoder.encode(JSON.stringify(["linkvault.delete.v1", config.url, id, previousSession, issuedAt]));
}

function ticketKey(config: Config) {
	return crypto.subtle.importKey("raw", encoder.encode(config.adminKey),
		{ name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

async function validChallenge(config: Config, session: Session, ticket: Challenge, now: number) {
	if (!ticket || typeof ticket.previousSession !== "string" || !Number.isSafeInteger(ticket.issuedAt) ||
		typeof ticket.signature !== "string" || !/^[A-Za-z0-9+/]{43}=$/.test(ticket.signature) ||
		ticket.previousSession === session.sessionId || ticket.issuedAt > now ||
		now - ticket.issuedAt >= lifetime || session.oauthAt < ticket.issuedAt || session.oauthAt > now + 5) {
		return false;
	}
	return crypto.subtle.verify("HMAC", await ticketKey(config), fromBase64Url(ticket.signature),
		message(config, session.userId, ticket.previousSession, ticket.issuedAt));
}

export async function handleDeleteAccount(req: Request, config: Config, request: typeof fetch = fetch) {
	if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
	if (req.method !== "POST") return json({ error: "method" }, 405);
	if (req.headers.get("content-type")?.split(";")[0] !== "application/json") return json({ error: "format" }, 415);
	if (!config.url || !config.adminKey || !config.publicKey) return json({ error: "configuration" }, 503);
	const body = await req.json().catch(() => null);
	const preparing = body?.action === "prepare";
	if (!body || (preparing ? Object.keys(body).length !== 1 :
		body.action !== "delete" || body.confirmation !== "DELETE" || !body.challenge || Object.keys(body).length !== 3)) {
		return json({ error: "invalid_request" }, 400);
	}
	try {
		const authorization = req.headers.get("authorization") ?? "";
		const session = await authenticate(config, authorization, request);
		if (!session) return json({ error: "authentication" }, 401);
		const now = Math.floor(Date.now() / 1000);
		if (preparing) {
			const signature = await crypto.subtle.sign("HMAC", await ticketKey(config),
				message(config, session.userId, session.sessionId, now));
			return json({
				ownerId: session.userId,
				challenge: { previousSession: session.sessionId, issuedAt: now, signature: btoa(String.fromCharCode(...new Uint8Array(signature))) },
				expiresAt: (now + lifetime) * 1000,
			});
		}
		if (!await validChallenge(config, session, body.challenge, now)) {
			return json({ error: "verify_again" }, 403);
		}

		// Revoke refresh tokens only after the final confirmation succeeds.
		const logout = await request(config.url + "/auth/v1/logout?scope=global", {
			method: "POST", headers: { apikey: config.publicKey, Authorization: authorization },
			signal: AbortSignal.timeout(8000), redirect: "error",
		});
		if (!logout.ok) return json({ error: "revoke_failed" }, 502);

		// Hard deletion cascades to public.vaults. Never accept a target user ID
		// from the caller or forward a caller's token to the admin endpoint.
		const adminHeaders = new Headers({ apikey: config.adminKey, "Content-Type": "application/json" });
		if (!config.adminKey.startsWith("sb_secret_")) adminHeaders.set("Authorization", "Bearer " + config.adminKey);
		const result = await request(config.url + "/auth/v1/admin/users/" + session.userId, {
			method: "DELETE", headers: adminHeaders, body: JSON.stringify({ should_soft_delete: false }),
			signal: AbortSignal.timeout(10000), redirect: "error",
		});
		if (!result.ok) return json({ error: "delete_failed" }, 502);
		return json({ deleted: true, ownerId: session.userId });
	} catch {
		// Never log tokens, PKCE codes, the ticket or raw Auth errors.
		return json({ error: "unavailable" }, 503);
	}
}
