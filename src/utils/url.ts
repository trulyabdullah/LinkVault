export function isValidURL(input: string): boolean {
	try {
		const url = new URL(input);
		return url.protocol === "https:" || url.protocol === "http:";
	} catch (error) {
		return false;
	}
}

export function getHostName(input: string): string | null {
	try {
		if (isValidURL(input)) {
			const url = new URL(input);
			const startUrl = url.hostname;
			return startUrl.startsWith("www.") ? startUrl.slice(4) : startUrl;
		}
		return null;
	} catch (error) {
		return null;
	}
}

const platforms: Record<string, string> = {
	"instagram.com": "Instagram",
	"facebook.com": "Facebook",
	"youtube.com": "YouTube",
	"youtu.be": "YouTube",
	"linkedin.com": "LinkedIn",
	"reddit.com": "Reddit",
	"chatgpt.com": "ChatGPT",
	"google.com": "Google",
};

export function detectPlatform(input: string): string | null {
	const host = getHostName(input);
	if (!host) return null;
	if (Object.hasOwn(platforms, host)) {
		return platforms[host] ?? "Unknown";
	}
	return "Unknown";
}

export function normalizeURL(input: string): string | null {
	if (!isValidURL(input)) return null;
	const url = new URL(input);
	return url.href;
}
