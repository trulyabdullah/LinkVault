import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

// Next emits inline hydration scripts in each static page. Trust their build
// hashes instead of allowing arbitrary inline scripts. Argon2 uses WebAssembly.
export function securityHeaders(html) {
	const hashes = new Set();
	for (const match of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)) {
		if (match[1]) hashes.add("'sha256-" + createHash("sha256").update(match[1].replace(/\r\n/g, "\n")).digest("base64") + "'");
	}
	return {
		"Content-Security-Policy": [
			"default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-ancestors 'none'",
			"frame-src 'none'", "form-action 'self'", "font-src 'self'", "img-src 'self' data:",
			"connect-src 'self' https://www.youtube.com/oembed https://i.ytimg.com/vi/",
			"style-src 'self' 'unsafe-inline'", "script-src 'self' 'wasm-unsafe-eval' " + [...hashes].join(" "),
		].join("; "),
		"X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
		"X-Frame-Options": "DENY", "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=()",
	};
}

export async function writeHeaders() {
	const pages = (await readdir("out")).filter(name => name.endsWith(".html"));
	const html = await Promise.all(pages.map(name => readFile("out/" + name, "utf8")));
	const lines = Object.entries(securityHeaders(html.join("\n"))).map(([name, value]) => "  " + name + ": " + value);
	if (lines.some(line => line.length > 2000)) throw new Error("Split CSP by route before deployment");
	await writeFile("out/_headers", "/*\n" + lines.join("\n") + "\n");
	await writeFile("out/_routes.json", JSON.stringify({ version: 1, include: ["/api/linkvault"], exclude: [] }));
}
