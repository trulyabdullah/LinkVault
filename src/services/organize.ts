import type { Vault } from "../types/vault.ts";
import { createFolder } from "./folderService.ts";

export type Collection = "folders" | "tags";

export function saveName(vault: Vault, kind: Collection, input: string, id?: string): Vault {
	const name = input.trim();
	const items = vault[kind];
	if (!name) throw new Error("Enter a name.");
	if (items.some((item) => item.id !== id && item.name.toLowerCase() === name.toLowerCase()))
		throw new Error("That name is already in use.");

	if (id) {
		return { ...vault, [kind]: items.map((item) => item.id === id ? { ...item, name } : item) };
	}
	if (kind === "folders") return { ...vault, folders: createFolder(vault.folders, name).folders };
	const tag = { id: crypto.randomUUID(), name, createdAt: new Date().toISOString() };
	return { ...vault, tags: [...vault.tags, tag] };
}

export function removeTag(vault: Vault, id: string): Vault {
	const updatedAt = new Date().toISOString();
	return {
		...vault,
		tags: vault.tags.filter((tag) => tag.id !== id),
		bookmarks: vault.bookmarks.map((item) => item.tagIds.includes(id)
			? { ...item, tagIds: item.tagIds.filter((tagId) => tagId !== id), updatedAt }
			: item),
	};
}

export function removeFolder(vault: Vault, id: string, moveTo: string): Vault {
	const folders = vault.folders.filter((item) => item.id !== id);
	const inUse = vault.bookmarks.some((item) => item.folderId === id);
	if (inUse && !folders.some((folder) => folder.id === moveTo))
		throw new Error("Choose another folder for these bookmarks.");

	// Forget the old default. The next save will resolve the website again.
	const updatedAt = new Date().toISOString();
	return {
		...vault,
		folders,
		rules: vault.rules.filter((rule) => rule.folderId !== id),
		bookmarks: vault.bookmarks.map((item) => item.folderId === id
			? { ...item, folderId: moveTo, updatedAt } : item),
	};
}

export function changeRule(vault: Vault, site: string, folderId: string): Vault {
	if (!vault.rules.some(rule => rule.site === site)) throw new Error("Unknown website rule.");
	if (folderId && !vault.folders.some(folder => folder.id === folderId)) throw new Error("Choose an existing folder.");
	const rules = folderId
		? vault.rules.map(rule => rule.site === site ? { ...rule, folderId } : rule)
		: vault.rules.filter(rule => rule.site !== site);
	return { ...vault, rules };
}
