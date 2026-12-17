import type { Vault } from "../types/vault.ts";
import { parseLink } from "../utils/url.ts";

// Fixed IDs and dates keep the initial page identical on the server and in the browser.
const examples = [
	[
		"sunset",
		"Lofi beats to focus and study",
		"https://www.youtube.com/watch?v=jfKfPfyJRdk",
		"Music",
		"My coding playlist.",
	],
	[
		"react",
		"React source code",
		"https://github.com/facebook/react",
		"Development",
		"Read how hooks work.",
	],
	[
		"bauhaus",
		"Bauhaus poster designs",
		"https://www.pinterest.com/search/pins/?q=bauhaus%20posters",
		"Design Inspiration",
		"",
	],
	[
		"mountains",
		"Weekend hiking trails",
		"https://www.reddit.com/r/hiking/",
		"Travel",
		"Look for routes with lake views.",
	],
	[
		"type",
		"A guide to variable fonts",
		"https://fonts.google.com/knowledge/introducing_type/introducing_variable_fonts",
		"Design",
		"",
	],
	[
		"arch",
		"ArchDaily architecture",
		"https://www.instagram.com/archdaily/",
		"Inspiration",
		"",
	],
	[
		"next",
		"Next.js examples",
		"https://github.com/vercel/next.js/tree/canary/examples",
		"Development",
		"",
	],
	[
		"space",
		"NASA live streams",
		"https://www.youtube.com/@NASA/streams",
		"",
		"",
	],
	[
		"icons",
		"Material Symbols",
		"https://fonts.google.com/icons",
		"Design Development",
		"",
	],
] as const;

const createdAt = "2025-01-01T00:00:00.000Z";
const label = (name: string) => ({ id: "example-" + name, name, createdAt });

export function exampleVault(): Vault {
	const tags = [
		"Design",
		"Development",
		"Inspiration",
		"Music",
		"Travel",
	].map(label);
	const bookmarks = examples.map(
		([cover, title, url, names, notes], index) => {
			const platform = parseLink(url)!.platform;
			const date = new Date(
				Date.parse(createdAt) - index * 86400000,
			).toISOString();
			return {
				id: "example-" + cover,
				title,
				url,
				notes,
				platform,
				folderId: label(platform).id,
				tagIds: names
					? names.split(" ").map((name) => label(name).id)
					: [],
				favorite: index === 0 || index === 4,
				createdAt: date,
				updatedAt: date,
			};
		},
	);
	const folders = [...new Set(bookmarks.map((item) => item.platform))].map(
		label,
	);
	const rules = folders.map((folder) => ({
		site: "platform:" + folder.name,
		folderId: folder.id,
	}));
	return { folders, tags, bookmarks, rules };
}

export function clearExamples(vault: Vault): Vault {
	const bookmarks = vault.bookmarks.filter(
		(item) => !item.id.startsWith("example-"),
	);
	const folders = vault.folders.filter(
		(folder) =>
			!folder.id.startsWith("example-") ||
			bookmarks.some((item) => item.folderId === folder.id),
	);
	const tags = vault.tags.filter(
		(tag) =>
			!tag.id.startsWith("example-") ||
			bookmarks.some((item) => item.tagIds.includes(tag.id)),
	);
	const rules = vault.rules.filter((rule) =>
		folders.some((folder) => folder.id === rule.folderId),
	);
	return { folders, tags, bookmarks, rules };
}

export function exampleCover(id: string, url: string) {
	return examples.find(
		([cover, , link]) => "example-" + cover === id && link === url,
	)?.[0];
}
