import { serveAccount } from "../server/adapter.js";

const devices = new Map();
const config = {
	NEXT_PUBLIC_SUPABASE_URL: "https://linkvault-test.supabase.co",
	NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
};

// Isolate outbound server traffic as well as browser redirects. The real HTTP
// server handles cookies, origin checks, PKCE, session renewal and authorization.
export async function useFixture(context, handler, user) {
	const device = crypto.randomUUID();
	await context.setExtraHTTPHeaders({ "x-test-device": device });
	devices.set(device, async (url, init) => {
		if (new URL(url).origin !== config.NEXT_PUBLIC_SUPABASE_URL) throw Error("Unexpected endpoint");
		if (user && new URL(url).pathname === "/auth/v1/user") return Response.json(user);
		const request = {
			url: () => url, headers: () => Object.fromEntries(new Headers(init.headers)),
			method: () => init.method, postData: () => init.body, postDataJSON: () => JSON.parse(init.body),
		};
		let reply;
		await handler({
			request: () => request,
			fulfill({ json, status = 200 }) {
				reply = json ? Response.json(json, { status }) : new Response(null, { status });
			},
			abort() { throw new TypeError("Simulated network interruption"); },
		});
		if (!reply) throw new Error("Missing fixture response");
		return reply;
	});
	context.on("close", () => devices.delete(device));
}

export function fixtureApi(req, res) {
	const upstream = devices.get(req.headers["x-test-device"]) ?? (() => { throw Error("External requests forbidden"); });
	return serveAccount(req, res, config, upstream);
}
