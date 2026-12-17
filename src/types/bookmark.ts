export interface Bookmark {
	readonly id: string;
	readonly url: string;
	originalUrl?: string;
	previewId?: string;
	title: string;
	platform: string;
	folderId: string;
	tagIds: string[];
	notes: string;
	favorite: boolean;
	readonly createdAt: string;
	updatedAt: string;
}
