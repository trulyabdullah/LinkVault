import { BookmarkMenu, MoveDialog } from "./BookmarkMenu";
import { ImportBookmarks } from "./ImportBookmarks";
import { Settings } from "./Settings";
import { cleanPreviews } from "../services/previews";
import { useCallback, useEffect, useRef, useState } from "react";
import {
	ArrowDownWideNarrow,
	BookmarkCheck,
	ChevronDown,
	LayoutGrid,
	List,
	Menu,
	CloudUpload,
	FileUp,
	KeyRound,
	LockKeyhole,
	LogOut,
	Plus,
	Search,
	SearchX,
	ShieldCheck,
	Trash2,
	X,
} from "lucide-react";
import type { Bookmark } from "../types/bookmark";
import type { Vault } from "../types/vault";
import { toggleFavorite } from "../services/bookmarkService";
import { libraryViews, matchesSearch } from "../services/library";
import { parseLink } from "../utils/url";
import { clearExamples } from "./examples";
import { localStore, VaultConflictError } from "../services/vaultStorage";
import type { CloudStore, SyncStatus } from "../services/cloudStore";
import { CopyToCloud, SyncBadge, SyncDialog } from "./CloudControls";
import type { VaultSession } from "../services/vaultSession";
import { DownloadBackup, RestoreDialog } from "./VaultBackups";
import { DeleteAccountDialog } from "./DeleteAccountDialog";
import { VaultSecurity } from "./VaultSecurity";
import { AccountControls, type useAccount } from "./Account";
import { Sidebar, type Selection } from "./Sidebar";
import { BookmarkCard } from "./BookmarkCard";
import { BookmarkForm, Dialog, NameForm, type Panel } from "./dialogs";

const all: Selection = { kind: "view", id: "All bookmarks" };

type DashboardProps = {
	vault: Vault;
	local?: {
		account: ReturnType<typeof useAccount>;
		cloud: CloudStore | null;
		status: SyncStatus;
		pullLatest: (signal: AbortSignal) => Promise<Vault | undefined>;
		switchVault: (cloud: boolean) => void;
		snapshot: VaultSession["snapshot"];
		vaultKey: CryptoKey;
		onUpdated: (session: VaultSession) => void;
	};
	onChange: (next: Vault) => Promise<void>;
	onExit: () => void;
};

export function Dashboard({ vault, local, onChange, onExit }: DashboardProps) {
	const demo = !local;
	const [saving, setSaving] = useState(false);
	const [saveError, setSaveError] = useState("");
	const [selection, setSelection] = useState(all);
	const [collapsed, setCollapsed] = useState({ folders: false, tags: false });
	const [tagIds, setTagIds] = useState<string[]>([]);
	const activeTags = tagIds.filter(id => vault.tags.some(tag => tag.id === id));
	const scope = local?.cloud?.ownerId ?? "local";
	const [limit, setLimit] = useState(100);
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState("Newest first");
	const [list, setList] = useState(false);
	const [panel, setPanel] = useState<Panel | null>(null);
	const closeMenu = useCallback(() => setPanel(current => current?.kind === "actions" ? null : current), []);
	const [notice, setNotice] = useState<{
		text: string;
		undo: Vault | null;
	} | null>(null);
	const search = useRef<HTMLInputElement>(null);
	const pullLatest = local?.pullLatest;
	useEffect(() => {
		if (local) void cleanPreviews(scope, new Set()).catch(() => {});
	}, [scope, demo]);
	const readyForUpdate =
		local?.status.state === "newer" &&
		!saving &&
		!notice?.undo &&
		(!panel || panel.kind === "sync");

	useEffect(() => {
		if (!pullLatest || !readyForUpdate) return;
		const controller = new AbortController();
		void pullLatest(controller.signal).then((next) => {
			if (!next || controller.signal.aborted) return;
			setSelection((old) =>
				old.kind === "view" ||
				next[old.kind].some((item) => item.id === old.id)
					? old
					: all,
			);
			setNotice({ text: "Updated from the cloud", undo: null });
		});
		return () => controller.abort();
	}, [readyForUpdate, pullLatest]);

	useEffect(() => {
		if (!saving || demo) return;
		function warnBeforeLeaving(event: BeforeUnloadEvent) {
			event.preventDefault();
			event.returnValue = true;
		}
		window.addEventListener("beforeunload", warnBeforeLeaving);
		return () =>
			window.removeEventListener("beforeunload", warnBeforeLeaving);
	}, [saving, demo]);

	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(
			() => setNotice(null),
			notice.undo ? 8000 : 3200,
		);
		return () => clearTimeout(timer);
	}, [notice]);

	useEffect(() => {
		if (panel || saving) return;
		function shortcut(event: KeyboardEvent) {
			if (
				(event.ctrlKey || event.metaKey) &&
				event.key.toLowerCase() === "k"
			) {
				event.preventDefault();
				search.current?.focus();
			}
		}
		function paste(event: ClipboardEvent) {
			if (event.target instanceof HTMLInputElement) return;
			const url = event.clipboardData?.getData("text").trim();
			if (url && parseLink(url)) setPanel({ kind: "bookmark", url });
		}
		document.addEventListener("keydown", shortcut);
		document.addEventListener("paste", paste);
		return () => {
			document.removeEventListener("keydown", shortcut);
			document.removeEventListener("paste", paste);
		};
	}, [panel, saving]);

	const { kind, id } = selection;
	const view = libraryViews.find((item) => item.name === id);
	const heading =
		kind === "view" ? id : vault[kind].find((item) => item.id === id)?.name;
	const folders = new Map(vault.folders.map(f => [f.id, f.name]));
	const folderName = (item: Bookmark) => folders.get(item.folderId)!;
	const tags = vault.tags.map((tag, index) => ({ ...tag, color: index % 6 }));
	const tagById = new Map(tags.map(tag => [tag.id, tag]));
	const tagsFor = (item: Bookmark) =>
		item.tagIds.map(id => tagById.get(id)!);
	const visible = vault.bookmarks.filter((item) => {
		if (kind === "view" && !view?.matches(item)) return false;
		if (kind === "folders" && item.folderId !== id) return false;
		if (!activeTags.every(tag => item.tagIds.includes(tag))) return false;
		if (!query.trim()) return true;
		return matchesSearch(
			item,
			folderName(item),
			tagsFor(item).map((t) => t.name),
			query,
		);
	});
	visible.sort((a, b) => {
		if (sort === "Title A–Z") return a.title.localeCompare(b.title);
		if (sort === "Oldest first")
			return a.createdAt.localeCompare(b.createdAt);
		return b.createdAt.localeCompare(a.createdAt);
	});

	function choose(next: Selection) {
		setLimit(100);
		if (next.kind === "tags") {
			setTagIds(activeTags.includes(next.id) ? activeTags.filter(id => id !== next.id) : [...activeTags, next.id]);
			if (selection.id === "Untagged") setSelection(all);
		} else {
			setTagIds([]);
			setSelection(next);
			setQuery("");
		}
		setPanel(null);
	}

	async function apply(next: Vault, text = "", showAll = false) {
		if (saving) return;
		setSaving(true);
		setSaveError("");
		try {
			await onChange(next);
			if (local) {
				const kept = new Set(next.bookmarks.map(b => b.previewId));
				const removed = new Set(vault.bookmarks.flatMap(b => b.previewId && !kept.has(b.previewId) ? [b.previewId] : []));
				if (removed.size) void cleanPreviews(scope, removed).catch(() => {});
			}
		} catch (error) {
			setSaveError(
				error instanceof VaultConflictError
					? error.message
					: "Couldn’t save changes. Check available browser storage and try again.",
			);
			return;
		} finally {
			setSaving(false);
		}
		setNotice(
			text
				? {
						text,
						undo:
							next.bookmarks.length < vault.bookmarks.length
								? vault
								: null,
					}
				: null,
		);
		setPanel(null);
		if (
			showAll ||
			(kind !== "view" && !next[kind].some((item) => item.id === id))
		)
			choose(all);
	}

	const add = () => setPanel({ kind: "bookmark" });
	const close = () => {
		if (saving) return;
		setSaveError("");
		setPanel(null);
	};
	const store = local?.cloud ?? localStore;
	const sidebar = (
		<Sidebar
			vault={vault}
			current={selection}
			collapsed={collapsed}
			toggle={group => setCollapsed(old => ({ ...old, [group]: !old[group] }))}
			activeTags={activeTags}
			choose={choose}
			open={setPanel}
			demo={demo}
			cloud={!!local?.cloud}
		/>
	);
	const openSync = () => setPanel({ kind: "sync" });
	const hasExamples =
		demo && vault.bookmarks.some((item) => item.id.startsWith("example-"));
	const formProps = { vault, apply, close, saving, saveError };

	return (
		<div className="app" inert={saving} aria-busy={saving}>
			<aside className="desktop">{sidebar}</aside>
			<main>
				<header className="toolbar">
					<button
						className="icon mobile"
						aria-label="Open navigation"
						onClick={() => setPanel({ kind: "menu" })}
					>
						<Menu />
					</button>
					<div className="search">
						<Search size={19} />
						<input
							ref={search}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							placeholder="Search"
							aria-label="Search bookmarks"
							onKeyDown={(e) => {
								if (e.key === "Escape") setQuery("");
							}}
						/>
						{query ? (
							<button
								className="icon"
								onClick={() => setQuery("")}
								aria-label="Clear search"
							>
								<X />
							</button>
						) : (
							<kbd>Ctrl K</kbd>
						)}
					</div>
					<div className="vault-actions">
						{local?.cloud && (
							<SyncBadge
								status={local.status}
								onClick={openSync}
							/>
						)}
						<button className="primary" onClick={add}>
							<Plus size={19} /> Add link
						</button>
						<button
							className="secondary exit-vault"
							onClick={onExit}
							aria-label={demo ? "Exit demo" : "Lock vault"}
							title={demo ? "Exit demo" : "Lock vault"}
						>
							{demo ? (
								<LogOut size={17} />
							) : (
								<LockKeyhole size={17} />
							)}
							<span>{demo ? "Exit demo" : "Lock vault"}</span>
						</button>
					</div>
				</header>

				<div className="content">
					{local?.cloud &&
						["newer", "conflict", "offline", "error"].includes(
							local.status.state,
						) && (
							<div className="sync-banner" role="status">
								<span>{local.status.message}</span>
								<button onClick={openSync}>
									{local.status.state === "conflict"
										? "Resolve"
										: "View sync"}
								</button>
							</div>
						)}
					{demo && (
						<button
							className="mobile session-mobile"
							onClick={() => setPanel({ kind: "session" })}
						>
							Demo · Changes reset on refresh
						</button>
					)}
					{saveError && !panel && (
						<p className="save-error" role="alert">
							{saveError}
						</p>
					)}
					<div className="library-context">{demo ? "Demo library" : local?.cloud ? "Cloud vault" : "Local vault"}</div>
					<div className="heading">
						<h1>
							{heading}
							<span className="count">{visible.length}</span>
						</h1>
						<div className="tools">
							<label className="sort">
								<ArrowDownWideNarrow size={17} />
								{sort}
								<ChevronDown size={15} />
								<select
									aria-label="Sort bookmarks"
									value={sort}
									onChange={(e) => setSort(e.target.value)}
								>
									<option>Newest first</option>
									<option>Oldest first</option>
									<option>Title A–Z</option>
								</select>
							</label>
							<div className="segmented">
								<button
									className="icon"
									aria-label="Grid view"
									aria-pressed={!list}
									onClick={() => setList(false)}
								>
									<LayoutGrid />
								</button>
								<button
									className="icon"
									aria-label="List view"
									aria-pressed={list}
									onClick={() => setList(true)}
								>
									<List />
								</button>
							</div>
						</div>
					</div>

					{activeTags.length > 0 && <div className="tag-picker filters" aria-label="All selected tags">
						{tags.filter(t => activeTags.includes(t.id)).map(t => <button key={t.id}
							aria-label={"Remove filter " + t.name} onClick={() => choose({ kind: "tags", id: t.id })}>
							{t.name}<X size={13} />
						</button>)}
						<button onClick={() => setTagIds([])}>Clear tags</button>
					</div>}
					{visible.length ? (
						<div className={list ? "cards list" : "cards"}>
							{visible.slice(0, limit).map((item) => (
								<BookmarkCard
									key={item.id}
									item={item}
									scope={scope}
									vaultKey={local?.vaultKey}
									tags={tagsFor(item)}
									folder={folderName(item)}
									menuOpen={panel?.kind === "actions" && panel.item.id === item.id}
									onMenu={target => setPanel({ kind: "actions", ...target })}
									onStar={() =>
										apply(toggleFavorite(vault, item.id))
									}
									onEdit={() =>
										setPanel({ kind: "bookmark", item })
									}
									onTag={(id) => choose({ kind: "tags", id })}
								/>
							))}
						</div>
					) : (
						<div className="empty">
							{query ? (
								<SearchX />
							) : vault.bookmarks.length ? (
								<BookmarkCheck />
							) : (
								<div className="empty-art" aria-hidden />
							)}
							<h2>
								{query
									? "No matching bookmarks"
									: "No bookmarks here yet"}
							</h2>
							{!query && !vault.bookmarks.length && (
								<p>
									Paste a link into your dashboard to sort it
									by site.
								</p>
							)}
							{query ? (
								<button
									className="secondary"
									onClick={() => setQuery("")}
								>
									Clear search
								</button>
							) : (
								<button className="primary" onClick={add}>
									<Plus size={18} /> Add link
								</button>
							)}
						</div>
					)}
					{visible.length > limit && <button className="secondary more" onClick={() => setLimit(limit + 100)}>Show more</button>}
				</div>
			</main>

			{panel?.kind === "actions" && <BookmarkMenu target={panel} close={closeMenu}
				edit={() => setPanel({ kind: "bookmark", item: panel.item })}
				remove={() => setPanel({ kind: "bookmark", item: panel.item, confirmDelete: true })}
				move={() => setPanel({ kind: "move", item: panel.item })}
				star={() => {
					closeMenu();
					void apply(toggleFavorite(vault, panel.item.id));
				}}
				notify={text => setNotice({ text, undo: null })}
			/>}
			{panel?.kind === "move" && <MoveDialog item={panel.item} {...formProps} />}
			{panel?.kind === "import" && <ImportBookmarks mode={demo ? "demo" : local?.cloud ? "cloud" : "local"} {...formProps} />}
			{panel?.kind === "menu" && (
				<Dialog title="Navigation" close={close} drawer>
					{sidebar}
				</Dialog>
			)}
			{panel?.kind === "bookmark" && (
				<BookmarkForm scope={scope} vaultKey={local?.vaultKey} panel={panel} {...formProps} />
			)}
			{panel?.kind === "settings" && <Settings {...formProps} />}
			{panel?.kind === "name" && (
				<NameForm panel={panel} {...formProps} />
			)}
			{panel?.kind === "upload" &&
				local?.account?.identity &&
				!local.cloud && (
					<CopyToCloud
						identity={local.account.identity}
						snapshot={local.snapshot}
						close={close}
						openCloud={() => local.switchVault(true)}
					/>
				)}
			{panel?.kind === "sync" && local?.cloud && (
				<SyncDialog
					cloud={local.cloud}
					status={local.status}
					snapshot={local.snapshot}
					close={close}
					reload={onExit}
					onReplaced={(session) => {
						local.onUpdated(session);
						choose(all);
						setSaveError("");
						setNotice({ text: "Cloud version loaded", undo: null });
					}}
				/>
			)}
			{(panel?.kind === "passphrase" || panel?.kind === "recovery") &&
				local && (
					<VaultSecurity
						mode={panel.kind}
						current={local.snapshot}
						close={close}
						store={store}
						onUpdated={(session, message) => {
							local.onUpdated(session);
							close();
							setNotice({ text: message, undo: null });
						}}
					/>
				)}
			{panel?.kind === "restore" && local && (
				<RestoreDialog
					current={local.snapshot}
					close={close}
					store={store}
					onRestored={(session) => {
						local.onUpdated(session);
						choose(all);
						setSaveError("");
						// Never let an old Undo action put the previous vault into this one.
						setNotice({ text: "Backup restored", undo: null });
					}}
				/>
			)}
			{panel?.kind === "deleteAccount" && local?.cloud && local.account?.identity && (
				<DeleteAccountDialog
					ownerId={local.account.identity.id}
					accountLabel={local.account.identity.label}
					snapshot={local.snapshot}
					pending={local.status.pending}
					close={close}
				/>
			)}
			{panel?.kind === "session" && (
				<Dialog
					title={
						demo
							? "Demo session"
							: local.cloud
								? "Cloud vault"
								: "Local vault"
					}
					close={close}
				>
					{demo ? (
						<p>
							Demo changes stay in this tab until you exit or
							refresh. They won’t be added to your vault.
						</p>
					) : (
						<>
							<AccountControls account={local.account} />
							<p>
								{local.cloud
									? "Changes are encrypted on this device and synced to your account. This browser keeps an encrypted copy."
									: "This vault is encrypted in this browser. Clearing site data removes it."}{" "}
								It locks on refresh or after 15 minutes of
								inactivity.
							</p>
							{local.account?.identity && (
								<div className="backup-buttons">
									{local.cloud ? (
										<button
											className="secondary"
											onClick={openSync}
										>
											Cloud sync
										</button>
									) : (
										<button
											className="secondary"
											onClick={() =>
												setPanel({ kind: "upload" })
											}
										>
											<CloudUpload size={17} /> Copy to
											cloud
										</button>
									)}
									<button
										className="secondary"
										onClick={() =>
											local.switchVault(!local.cloud)
										}
									>
										{local.cloud
											? "Open local vault"
											: "Open cloud vault"}
									</button>
								</div>
							)}
							<section className="backup-tools">
								<h3>Security</h3>
								<p>
									{local.snapshot.recoveryWrap
										? "Recovery is on. Your saved key can reset a forgotten passphrase."
										: "Recovery is off. Set up a key in case you forget your passphrase."}
								</p>
								<div className="backup-buttons">
									<button
										className="secondary"
										onClick={() =>
											setPanel({ kind: "passphrase" })
										}
									>
										<KeyRound size={17} /> Change passphrase
									</button>
									<button
										className="secondary"
										onClick={() =>
											setPanel({ kind: "recovery" })
										}
									>
										<ShieldCheck size={17} /> Recovery key
									</button>
								</div>
							</section>
							<section className="backup-tools">
								<h3>Encrypted backups</h3>

								<p>
									Save a .linkvault file. Each backup keeps
									the passphrase and any recovery key active
									when you made it.
								</p>
								<div className="backup-buttons">
									<DownloadBackup snapshot={local.snapshot} />
									<button
										className="secondary"
										onClick={() =>
											setPanel({ kind: "restore" })
										}
									>
										<FileUp size={17} /> Restore backup
									</button>
								</div>
							</section>
							{local.cloud && (
								<section className="backup-tools">
									<h3>Danger zone</h3>
									<p>
										Permanently delete your account and all
										associated cloud data. This action
										cannot be undone.
									</p>

									<div className="backup-buttons">
										<button
											className="primary danger"
											onClick={() =>
												setPanel({
													kind: "deleteAccount",
												})
											}
										>
											<Trash2 size={17} /> Delete account
										</button>
									</div>
								</section>
							)}
						</>
					)}
					{hasExamples && (
						<p>
							You can remove the example bookmarks and keep links
							you added yourself.
						</p>
					)}
					<div className="actions">
						<button className="secondary" onClick={close}>
							Close
						</button>
						<button className="primary" onClick={onExit}>
							{demo ? "Exit demo" : "Lock vault"}
						</button>
						{hasExamples && (
							<button
								className="primary"
								onClick={() =>
									apply(
										clearExamples(vault),
										"Examples removed",
										true,
									)
								}
							>
								Remove examples
							</button>
						)}
					</div>
				</Dialog>
			)}
			{notice && !panel && (
				<div className="toast" role="status">
					{notice.text}
					{notice.undo && (
						<button
							onClick={() => {
								if (notice.undo) void apply(notice.undo);
							}}
						>
							Undo
						</button>
					)}
				</div>
			)}
		</div>
	);
}
