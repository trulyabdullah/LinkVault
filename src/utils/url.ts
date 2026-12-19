const platforms: Record<string, string> = {
	"x.com": "X (Twitter)",
	"twitter.com": "X (Twitter)",
	"t.co": "X (Twitter)",
	"gemini.google.com": "Gemini",
	"amzn.to": "Amazon",
	"amzn.in": "Amazon",
	"amzn.asia": "Amazon",
	"amzn.eu": "Amazon",
	"amzn.com": "Amazon",
	"a.co": "Amazon",
	"instagram.com": "Instagram",
	"pinterest.com": "Pinterest",
	"pin.it": "Pinterest",
	"facebook.com": "Facebook",
	"youtube.com": "YouTube",
	"youtu.be": "YouTube",
	"linkedin.com": "LinkedIn",
	"reddit.com": "Reddit",
	"redd.it": "Reddit",
	"chatgpt.com": "ChatGPT",
	"chat.openai.com": "ChatGPT",
	"claude.ai": "Claude",
	"leetcode.com": "LeetCode",
	"google.com": "Google",
	"google.co.in": "Google",
	"github.com": "GitHub",
};

for (const region of [
	"com", "in", "co.uk", "ca", "com.au", "com.mx", "com.br", "co.jp", "co.za",
	"ae", "com.be", "com.tr", "de", "eg", "es", "fr", "ie", "it", "nl", "pl", "sa", "se", "sg",
]) platforms["amazon." + region] = "Amazon";

function platformFor(host: string, path: string) {
	if (host === "g.co" && /^\/gemini\/share(?:\/|$)/.test(path)) return "Gemini";

	// Check the most specific domain first so Gemini takes priority over Google.
	let domain = host;
	while (domain.includes(".")) {
		if (Object.hasOwn(platforms, domain)) return platforms[domain]!;
		domain = domain.slice(domain.indexOf(".") + 1);
	}
	return "Unknown";
}

export function parseLink(input: string) {
	const text = input.trim();
	if (/[\\\u0000-\u001f\u007f]/.test(text)) return null;
	if (!/^https?:\/\//i.test(text)) return null;

	let url: URL;
	try {
		url = new URL(text);
	} catch {
		return null;
	}
	if (url.username || url.password) return null;

	const host = url.hostname.replace(/^www\./, "");
	if (!host || host.startsWith(".")) return null;
	return { url: url.href, host, platform: platformFor(host, url.pathname) };
}

export function isValidURL(input: string): boolean {
	return parseLink(input) !== null;
}

export function getHostName(input: string): string | null {
	return parseLink(input)?.host ?? null;
}

export function detectPlatform(input: string): string | null {
	return parseLink(input)?.platform ?? null;
}

export function normalizeURL(input: string): string | null {
	return parseLink(input)?.url ?? null;
}
