import type { Vault } from "../types/vault.ts";
import { normalizeURL } from "../utils/url.ts";
import type { StoredVault } from "./vaultStorage.ts";

function isObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): value is string {
	return typeof value === "string" && value.trim().length > 0;
}

// IndexedDB and JSON.parse can both return values that don't match our TypeScript types.
export function isStoredVault(value: unknown): value is StoredVault {
	if (!isObject(value)) return false;
	const { wrappedVaultKey: key, encryptedVault: data } = value;
	return (value.recoveryWrap === undefined ||
			(value.recoveryWrap instanceof ArrayBuffer && value.recoveryWrap.byteLength === 40))
		&& isObject(key) && key.version === 1
		&& key.salt instanceof Uint8Array && key.salt.byteLength === 16
		&& key.wrappedKey instanceof ArrayBuffer && key.wrappedKey.byteLength === 40
		&& isObject(data) && data.iv instanceof Uint8Array && data.iv.byteLength === 12
		&& data.ciphertext instanceof ArrayBuffer && data.ciphertext.byteLength >= 16;
}

function collectIds(items: unknown[]): Set<string> | undefined {
	const ids = new Set<string>();
	for (const item of items) {
		if (!isObject(item) || !hasText(item.id) || ids.has(item.id)
			|| !hasText(item.name) || !hasText(item.createdAt)) return;
		ids.add(item.id);
	}
	return ids;
}

export function isVault(value: unknown): value is Vault {
	if (!isObject(value)) return false;
	const { folders, tags, bookmarks, rules } = value;
	if (value.previewDefault !== undefined && !["ask", "always", "never"].some(v => v === value.previewDefault)) return false;
	if (!Array.isArray(folders) || !Array.isArray(tags)
		|| !Array.isArray(bookmarks) || !Array.isArray(rules)) return false;

	const folderIds = collectIds(folders);
	const tagIds = collectIds(tags);
	if (!folderIds || !tagIds) return false;

	const sites = new Set<string>();
	for (const rule of rules) {
		if (!isObject(rule) || !hasText(rule.site) || sites.has(rule.site)
			|| !hasText(rule.folderId) || !folderIds.has(rule.folderId)) return false;
		sites.add(rule.site);
	}

	const ids = new Set<string>();
	const urls = new Set<string>();
	for (const item of bookmarks) {
		if (!isObject(item) || !hasText(item.id) || ids.has(item.id)
			|| !hasText(item.url) || normalizeURL(item.url) !== item.url || urls.has(item.url)
			|| (item.originalUrl !== undefined && (!hasText(item.originalUrl) || normalizeURL(item.originalUrl) !== item.url))
			|| (item.previewId !== undefined && (!hasText(item.previewId) || !/^[a-f0-9-]{36}$/.test(item.previewId)))
			|| !hasText(item.title) || !hasText(item.platform)
			|| typeof item.notes !== "string" || typeof item.favorite !== "boolean"
			|| !hasText(item.createdAt) || !hasText(item.updatedAt)
			|| !hasText(item.folderId) || !folderIds.has(item.folderId)
			|| !Array.isArray(item.tagIds) || item.tagIds.some(id => !tagIds.has(id))) return false;
		ids.add(item.id);
		urls.add(item.url);
	}
	return true;
}
