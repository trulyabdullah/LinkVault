const platforms: Record<string, string> = {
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
	// Match m.youtube.com, but never fakeyoutube.com or youtube.com.example.org.
	const match = Object.entries(platforms).find(
		([domain]) => host === domain || host.endsWith("." + domain),
	);
	return { url: url.href, host, platform: match?.[1] ?? "Unknown" };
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
