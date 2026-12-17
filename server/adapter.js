import { Readable } from "node:stream";
import { handleAccount } from "../functions/api/linkvault.ts";

// Use the same Web Request handler in local development and on Pages.
export async function serveAccount(req, res, env, upstream = fetch) {
	const url = new URL("/api/linkvault", "http://" + req.headers.host);
	if (!["localhost", "127.0.0.1"].includes(url.hostname)) {
		res.writeHead(403).end();
		return;
	}
	const request = new Request(url, {
		method: req.method, headers: req.headers,
		...(req.method === "POST" && { body: Readable.toWeb(req), duplex: "half" }),
	});
	const reply = await handleAccount(request, env, upstream);
	const headers = Object.fromEntries(reply.headers);
	headers["set-cookie"] = reply.headers.getSetCookie();
	res.writeHead(reply.status, headers).end(Buffer.from(await reply.arrayBuffer()));
}
