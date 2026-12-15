import type { Folder } from "../types/folder.ts";

export function createFolder(folders: readonly Folder[], name: string) {
	const trimmed = name.trim();
	if (!trimmed) throw new Error("Name can't be empty.");
	if (findFolderByName(folders, trimmed))
		throw new Error("Folder with this name already exists.");

	const folder: Folder = {
		id: crypto.randomUUID(),
		name: trimmed,
		createdAt: new Date().toISOString(),
	};
	return { folder, folders: [...folders, folder] };
}

export function findFolderByName(
	folders: readonly Folder[],
	name: string,
): Folder | null {
	const key = name.trim().toLowerCase();
	return folders.find((folder) => folder.name.toLowerCase() === key) ?? null;
}

export function getOrCreateFolder(folders: readonly Folder[], name: string) {
	const folder = findFolderByName(folders, name);
	return folder ? { folder, folders } : createFolder(folders, name);
}
