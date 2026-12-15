import type { Folder } from "../types/folder.ts";

const folders: Folder[] = [];

export function createFolder(name: string): Folder {
	if (name.trim() === "") throw new Error("Name can't be empty.");
	if (findFolderByName(name))
		throw new Error("Folder with this name already exists.");
	const date: string = new Date().toISOString();
	const newFolder: Folder = {
		id: crypto.randomUUID(),
		name: name.trim(),
		createdAt: date,
	};
	folders.push(newFolder);
	return newFolder;
}

export function findFolderByName(name: string): Folder | null {
	const isFound = folders.find(
		(item) => item.name.toLowerCase() === name.trim().toLowerCase(),
	);
	if (isFound) return isFound;
	return null;
}

export function getOrCreateFolder(name: string): Folder {
	const existingFolderFound: Folder | null = findFolderByName(name);
	if (!existingFolderFound) return createFolder(name);
	else return existingFolderFound;
}
