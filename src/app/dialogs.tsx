import type { MenuTarget } from "./BookmarkMenu";
import { fetchPreview, savePreview, videoId } from "../services/previews";
import {
	useEffect,
	useRef,
	useState,
	type FormEvent,
	type ReactNode,
} from "react";
import { Check, Folder, Trash2, X } from "lucide-react";
import type { Bookmark } from "../types/bookmark";
import type { Vault } from "../types/vault";
import { parseLink } from "../utils/url";
import {
	destinationFor,
	editBookmark,
	findBookmarkByURL,
	saveBookmark,
} from "../services/bookmarkService";
import {
	removeFolder,
	removeTag,
	saveName,
	type Collection,
} from "../services/organize";

type LinkPanel = { kind: "bookmark"; item?: Bookmark; url?: string; confirmDelete?: boolean };
type NamePanel = { kind: "name"; group: Collection; id?: string };
export type Panel =
	| ({ kind: "actions" } & MenuTarget)
	| { kind: "move"; item: Bookmark }
	| LinkPanel
	| NamePanel
	| {
			kind:
				| "session"
				| "settings"
				| "import"
				| "menu"
				| "deleteAccount"
				| "restore"
				| "passphrase"
				| "recovery"
				| "upload"
				| "sync";
	  };

type FormProps<T> = {
	panel: T;
	vault: Vault;
	saving: boolean;
	saveError: string;
	apply: (next: Vault, message: string, showAll?: boolean) => Promise<void>;
	close: () => void;
};

type DialogProps = {
	title: string;
	children: ReactNode;
	close: () => void;
	drawer?: boolean;
};

export function Dialog({ title, children, close, drawer }: DialogProps) {
	const ref = useRef<HTMLDialogElement>(null);
	useEffect(() => {
		const dialog = ref.current!;
		dialog.showModal();
		dialog.querySelector<HTMLInputElement>("[data-focus]")?.focus();
		return () => dialog.close();
	}, []);
	return (
		<dialog
			ref={ref}
			aria-label={title}
			className={drawer ? "drawer" : ""}
			onCancel={(e) => {
				e.preventDefault();
				close();
			}}
			onClick={(e) => {
				if (e.target === ref.current) close();
			}}
		>
			<div className="dialog-body">
				{!drawer && <h2>{title}</h2>}
				<button
					className="icon close"
					onClick={close}
					aria-label="Close dialog"
				>
					<X />
				</button>
				{children}
			</div>
		</dialog>
	);
}

function errorText(error: unknown) {
	return error instanceof Error
		? error.message
		: "Something went wrong. Please try again.";
}

export function NameForm({
	panel,
	vault,
	apply,
	close,
	saving,
	saveError,
}: FormProps<NamePanel>) {
	const { group, id } = panel;
	const noun = group === "folders" ? "folder" : "tag";
	const current = vault[group].find((entry) => entry.id === id);
	const [name, setName] = useState(current?.name ?? "");
	const [deleting, setDeleting] = useState(false);
	const [moveTo, setMoveTo] = useState("");
	const [error, setError] = useState("");
	const inUse =
		group === "folders" && vault.bookmarks.some((b) => b.folderId === id);

	function submit(event: FormEvent) {
		event.preventDefault();
		setError("");
		try {
			if (deleting && id) {
				const removed =
					group === "tags"
						? removeTag(vault, id)
						: removeFolder(vault, id, moveTo);
				apply(
					removed,
					group === "tags" ? "Tag removed" : "Folder removed",
				);
			} else {
				apply(
					saveName(vault, group, name, id),
					id ? "Name updated" : "Created " + name.trim(),
				);
			}
		} catch (error) {
			setError(errorText(error));
		}
	}

	return (
		<Dialog
			title={(deleting ? "Delete " : id ? "Edit " : "New ") + noun}
			close={close}
		>
			<form onSubmit={submit} inert={saving}>
				{deleting ? (
					<>
						<p>
							Remove “{current?.name}”?{" "}
							{group === "tags"
								? "Your bookmarks will stay in their folders."
								: "Links from this folder’s sites will be sorted again on the next save."}
						</p>
						{inUse && (
							<label>
								Move bookmarks to
								<select
									value={moveTo}
									onChange={(e) => setMoveTo(e.target.value)}
								>
									<option value="">
										Choose another folder
									</option>
									{vault.folders
										.filter((f) => f.id !== id)
										.map((f) => (
											<option key={f.id} value={f.id}>
												{f.name}
											</option>
										))}
								</select>
								{vault.folders.length === 1 && (
									<small>Create another folder first.</small>
								)}
							</label>
						)}
					</>
				) : (
					<label>
						Name
						<input
							data-focus
							value={name}
							maxLength={60}
							onChange={(e) => setName(e.target.value)}
						/>
					</label>
				)}
				{(error || saveError) && (
					<p role="alert" className="error">
						{error || saveError}
					</p>
				)}
				<div className="actions">
					{id && !deleting && (
						<button
							type="button"
							className="remove"
							onClick={() => {
								setError("");
								setDeleting(true);
							}}
						>
							<Trash2 size={16} /> Delete
						</button>
					)}
					<button
						type="button"
						className="secondary"
						onClick={deleting ? () => setDeleting(false) : close}
					>
						Cancel
					</button>
					<button
						disabled={deleting && inUse && !moveTo}
						className={deleting ? "primary danger" : "primary"}
					>
						{saving
							? "Saving…"
							: deleting
								? "Delete"
								: id
									? "Save"
									: "Create"}
					</button>
				</div>
			</form>
		</Dialog>
	);
}

export function BookmarkForm({
	scope, vaultKey,
	panel,
	vault,
	apply,
	close,
	saving,
	saveError,
}: FormProps<LinkPanel> & { scope: string; vaultKey: CryptoKey | undefined }) {
	const [item, setItem] = useState(panel.item);
	const [url, setUrl] = useState(item?.originalUrl ?? item?.url ?? panel.url ?? "");
	const [title, setTitle] = useState(item?.title ?? "");
	const [notes, setNotes] = useState(item?.notes ?? "");
	const [folder, setFolder] = useState(item?.folderId ?? "");
	const [tags, setTags] = useState(item?.tagIds ?? []);
	const [error, setError] = useState("");
	const [deleting, setDeleting] = useState(!!panel.confirmDelete);
	const [previewEnabled, setPreviewEnabled] = useState(item ? !!item.previewId : vault.previewDefault === "always");
	const [refresh, setRefresh] = useState(false);
	const [fetching, setFetching] = useState(false);
	const task = useRef<AbortController | null>(null);
	useEffect(() => () => task.current?.abort(), []);
	const link = parseLink(url);
	const supported = !!videoId(url);
	const existingPreview = item && item.url === link?.url && item.previewId;
	async function commit(next: Vault, id: string, message: string, showAll = false) {
		let previewId = previewEnabled && supported ? existingPreview || undefined : undefined;
		if (vaultKey && supported && previewEnabled && (!previewId || refresh)) {
			const controller = new AbortController();
			task.current = controller;
			setFetching(true);
			try {
				const preview = await fetchPreview(url, controller.signal);
				if (controller.signal.aborted) return;
				if (preview) previewId = await savePreview(scope, vaultKey, preview);
				else message += " · Preview unavailable";
			} catch { message += " · Preview unavailable"; }
			if (controller.signal.aborted) return;
			setFetching(false);
		}
		const bookmarks = next.bookmarks.map(b => {
			if (b.id !== id) return b;
			const updated = { ...b };
			if (previewId) updated.previewId = previewId;
			else delete updated.previewId;
			return updated;
		});
		await apply({ ...next, bookmarks }, message, showAll);
	}
	const destination = link && destinationFor(vault, link);
	const existing = findBookmarkByURL(vault, url);
	const duplicate = existing && existing.id !== item?.id ? existing : null;

	function editExisting(bookmark: Bookmark) {
		setItem(bookmark);
		setUrl(bookmark.originalUrl ?? bookmark.url);
		setPreviewEnabled(!!bookmark.previewId);
		setRefresh(false);
		setTitle(bookmark.title);
		setNotes(bookmark.notes);
		setFolder(bookmark.folderId);
		setTags(bookmark.tagIds);
		setError("");
	}

	function submit(event: FormEvent) {
		event.preventDefault();
		setError("");
		try {
			if (item && deleting) {
				const bookmarks = vault.bookmarks.filter(
					(b) => b.id !== item.id,
				);
				apply({ ...vault, bookmarks }, "Bookmark deleted");
			} else if (item) {
				const updated = editBookmark(vault, item.id, {
					url,
					title,
					notes,
					tagIds: tags,
					folderId: folder,
				});
				void commit(updated, item.id, "Bookmark updated");
			} else {
				const result = saveBookmark(vault, {
					url,
					title,
					notes,
					tagIds: tags,
					folderName: folder,
				});
				switch (result.status) {
					case "invalid-url":
						return setError(
							"Paste a full http:// or https:// link.",
						);
					case "needs-folder":
						return setError(
							"Choose or name a folder for " + result.host + ".",
						);
					case "duplicate":
						return setError("You already saved this link.");
					case "saved": {
						const next = result.vault;
						const saved = result.bookmark;
						const name = next.folders.find(
							(f) => f.id === saved.folderId,
						)!.name;
						void commit(next, saved.id, "Saved to " + name, true);
					}
				}
			}
		} catch (error) {
			setError(errorText(error));
		}
	}

	return (
		<Dialog
			title={
				deleting
					? "Delete bookmark?"
					: item
						? "Edit bookmark"
						: "Add link"
			}
			close={close}
		>
			<form onSubmit={submit} inert={saving || fetching}>
				{deleting ? (
					<p>Delete “{item?.title}” from your bookmarks?</p>
				) : (
					<>
						<label>
							Link
							<input
								data-focus
								placeholder="https://..."
								value={url}
								autoComplete="off"
								onChange={(e) => {
									setUrl(e.target.value);
									setRefresh(false);
									setPreviewEnabled(e.target.value === (item?.originalUrl ?? item?.url) ?
										!!item?.previewId : vault.previewDefault === "always");
									setError("");
									if (!item) setFolder("");
								}}
							/>
						</label>
						{duplicate && (
							<div className="hint" role="status">
								Already saved as “{duplicate.title}” in{" "}
								{
									vault.folders.find(
										(f) => f.id === duplicate.folderId,
									)?.name
								}
								.
								{!item && (
									<button
										className="text-button"
										type="button"
										onClick={() => editExisting(duplicate)}
									>
										Edit existing
									</button>
								)}
							</div>
						)}
						{item ? (
							<label>
								Folder
								<select
									value={folder}
									onChange={(e) => setFolder(e.target.value)}
								>
									{vault.folders.map((f) => (
										<option key={f.id} value={f.id}>
											{f.name}
										</option>
									))}
								</select>
							</label>
						) : (
							destination &&
							!duplicate &&
							(destination.name ? (
								<div className="hint">
									<Folder size={15} /> Saves to{" "}
									{destination.name}
								</div>
							) : (
								<label>
									Folder for {link?.host}
									<input
										list="folders"
										value={folder}
										onChange={(e) =>
											setFolder(e.target.value)
										}
										placeholder="Choose a folder or type a new name"
									/>
									<datalist id="folders">
										{vault.folders.map((f) => (
											<option key={f.id} value={f.name} />
										))}
									</datalist>
									<small>
										Future links from this site will go
										here.
									</small>
								</label>
							))
						)}
						<label>
							Title
							<input
								value={title}
								placeholder={link?.host ?? "Optional title"}
								onChange={(e) => setTitle(e.target.value)}
							/>
						</label>
						<label>
							Notes
							<textarea
								rows={2}
								value={notes}
								onChange={(e) => setNotes(e.target.value)}
								placeholder="What do you want to remember?"
							/>
						</label>
						{vaultKey && <div className="preview-choice">
							<label className="gate-check">
								<input type="checkbox" disabled={!supported} checked={supported && previewEnabled}
									onChange={e => setPreviewEnabled(e.target.checked)} />
								Fetch link preview
							</label>
							<small>{supported ? "YouTube and its image service receive the video ID and your IP address. Your title stays unchanged."
								: "Available for public YouTube videos. Other links use a local cover."}</small>
							{supported && previewEnabled && <small>The encrypted preview stays on this device for seven days. Use refresh to get it on another device.</small>}
							{existingPreview && previewEnabled && <label className="gate-check">
								<input type="checkbox" checked={refresh} onChange={e => setRefresh(e.target.checked)} />
								Refresh on save
							</label>}
							{existingPreview && !previewEnabled && <small>Saving removes this preview.</small>}
						</div>}
						{vault.tags.length > 0 && (
							<fieldset>
								<legend>Tags</legend>
								<div className="tag-picker">
									{vault.tags.map((tag) => {
										const selected = tags.includes(tag.id);
										return (
											<button
												key={tag.id}
												type="button"
												aria-pressed={selected}
												onClick={() =>
													setTags(
														selected
															? tags.filter(
																	(id) =>
																		id !==
																		tag.id,
																)
															: [...tags, tag.id],
													)
												}
											>
												{selected && (
													<Check size={13} />
												)}
												{tag.name}
											</button>
										);
									})}
								</div>
							</fieldset>
						)}
					</>
				)}
				{(error || saveError) && (
					<p className="error" role="alert">
						{error || saveError}
					</p>
				)}
				<div className="actions">
					{item && !deleting && (
						<button
							type="button"
							className="remove"
							onClick={() => setDeleting(true)}
						>
							<Trash2 size={16} /> Delete
						</button>
					)}
					<button
						type="button"
						className="secondary"
						onClick={deleting && !panel.confirmDelete ? () => setDeleting(false) : close}
					>
						Cancel
					</button>
					<button
						className={deleting ? "primary danger" : "primary"}
						disabled={!deleting && !!duplicate}
					>
						{fetching ? "Fetching…" : saving
							? "Saving…"
							: deleting
								? "Delete"
								: item
									? "Save changes"
									: "Save link"}
					</button>
				</div>
			</form>
		</Dialog>
	);
}
