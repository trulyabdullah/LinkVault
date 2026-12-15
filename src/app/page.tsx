"use client";

import { useEffect, useRef, useState } from "react";
import {
	ArrowDownWideNarrow, BookmarkCheck, ChevronDown, LayoutGrid, List, Menu,
	Monitor, Plus, Search, SearchX, X,
} from "lucide-react";
import type { Bookmark } from "../types/bookmark";
import type { Vault } from "../types/vault";
import { toggleFavorite } from "../services/bookmarkService";
import { libraryViews, matchesSearch } from "../services/library";
import { parseLink } from "../utils/url";
import { clearExamples, exampleVault } from "./examples";
import { Sidebar, type Selection } from "./Sidebar";
import { BookmarkCard } from "./BookmarkCard";
import { BookmarkForm, Dialog, NameForm, type Panel } from "./dialogs";

const all: Selection = { kind: "view", id: "All bookmarks" };

export default function Home() {
	const [vault, setVault] = useState(exampleVault);
	const [selection, setSelection] = useState(all);
	const [query, setQuery] = useState("");
	const [sort, setSort] = useState("Newest first");
	const [list, setList] = useState(false);
	const [panel, setPanel] = useState<Panel | null>(null);
	const [notice, setNotice] = useState<{ text: string; undo: Vault | null } | null>(null);
	const search = useRef<HTMLInputElement>(null);

	useEffect(() => {
		if (!notice) return;
		const timer = setTimeout(() => setNotice(null), notice.undo ? 8000 : 3200);
		return () => clearTimeout(timer);
	}, [notice]);

	useEffect(() => {
		if (panel) return;
		function shortcut(event: KeyboardEvent) {
			if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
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
	}, [panel]);

	const { kind, id } = selection;
	const view = libraryViews.find((item) => item.name === id);
	const heading = kind === "view" ? id : vault[kind].find((item) => item.id === id)?.name;
	const folderName = (item: Bookmark) => vault.folders.find((f) => f.id === item.folderId)!.name;
	const tags = vault.tags.map((tag, index) => ({ ...tag, color: index % 6 }));
	const tagsFor = (item: Bookmark) => tags.filter((t) => item.tagIds.includes(t.id));
	const visible = vault.bookmarks.filter((item) => {
		if (kind === "view" && !view?.matches(item)) return false;
		if (kind === "folders" && item.folderId !== id) return false;
		if (kind === "tags" && !item.tagIds.includes(id)) return false;
		return matchesSearch(item, folderName(item), tagsFor(item).map((t) => t.name), query);
	});
	visible.sort((a, b) => {
		if (sort === "Title A–Z") return a.title.localeCompare(b.title);
		if (sort === "Oldest first") return a.createdAt.localeCompare(b.createdAt);
		return b.createdAt.localeCompare(a.createdAt);
	});

	function choose(next: Selection) {
		setSelection(next);
		setQuery("");
		setPanel(null);
	}

	function apply(next: Vault, text: string, showAll = false) {
		setVault(next);
		setNotice({ text, undo: next.bookmarks.length < vault.bookmarks.length ? vault : null });
		setPanel(null);
		if (showAll || (kind !== "view" && !next[kind].some((item) => item.id === id))) choose(all);
	}

	const add = () => setPanel({ kind: "bookmark" });
	const close = () => setPanel(null);
	const sidebar = <Sidebar vault={vault} current={selection} choose={choose} open={setPanel} />;
	const hasExamples = vault.bookmarks.some((item) => item.id.startsWith("example-"));

	return (
		<div className="app">
			<aside className="desktop">{sidebar}</aside>
			<main>
				<header className="toolbar">
					<button className="icon mobile" aria-label="Open navigation" onClick={() => setPanel({ kind: "menu" })}><Menu /></button>
					<div className="search">
						<Search size={19} />
						<input ref={search} value={query} onChange={(e) => setQuery(e.target.value)}
							placeholder="Search bookmarks..." aria-label="Search bookmarks"
							onKeyDown={(e) => { if (e.key === "Escape") setQuery(""); }} />
						{query ? <button className="icon" onClick={() => setQuery("")} aria-label="Clear search"><X /></button> : <kbd>Ctrl K</kbd>}
					</div>
					<button className="primary" onClick={add}><Plus size={19} /> Add link</button>
				</header>

				<div className="content">
					<div className="mobile session-mobile"><Monitor size={14} /> Temporary session · Resets on refresh</div>
					<div className="heading">
						<h1>{heading}<span className="count">{visible.length}</span></h1>
						<div className="tools">
							<label className="sort">
								<ArrowDownWideNarrow size={17} />{sort}<ChevronDown size={15} />
								<select aria-label="Sort bookmarks" value={sort} onChange={(e) => setSort(e.target.value)}>
									<option>Newest first</option><option>Oldest first</option><option>Title A–Z</option>
								</select>
							</label>
							<div className="segmented">
								<button className="icon" aria-label="Grid view" aria-pressed={!list} onClick={() => setList(false)}><LayoutGrid /></button>
								<button className="icon" aria-label="List view" aria-pressed={list} onClick={() => setList(true)}><List /></button>
							</div>
						</div>
					</div>

					{visible.length ? <div className={list ? "cards list" : "cards"}>
						{visible.map((item) => (
							<BookmarkCard key={item.id} item={item} tags={tagsFor(item)} folder={folderName(item)}
								onStar={() => { setNotice(null); setVault(toggleFavorite(vault, item.id)); }}
								onEdit={() => setPanel({ kind: "bookmark", item })}
								onTag={(id) => choose({ kind: "tags", id })} />
						))}
					</div> : <div className="empty">
						{query ? <SearchX /> : <BookmarkCheck />}
						<h2>{query ? "No matching bookmarks" : "No bookmarks here yet"}</h2>
						{query ? <button className="secondary" onClick={() => setQuery("")}>Clear search</button>
							: <button className="primary" onClick={add}><Plus size={18} /> Add link</button>}
					</div>}
				</div>
			</main>

			{panel?.kind === "menu" && <Dialog title="Navigation" close={close} drawer>{sidebar}</Dialog>}
			{panel?.kind === "bookmark" && <BookmarkForm panel={panel} vault={vault} apply={apply} close={close} />}
			{panel?.kind === "name" && <NameForm panel={panel} vault={vault} apply={apply} close={close} />}
			{panel?.kind === "session" && <Dialog title="Temporary session" close={close}>
				<p>Changes stay in this tab until you refresh or close it. Use public links while we build encrypted storage.</p>
				{hasExamples && <p>You can remove the example bookmarks and keep links you added yourself.</p>}
				<div className="actions">
					<button className="secondary" onClick={close}>Close</button>
					{hasExamples && <button className="primary" onClick={() => apply(clearExamples(vault), "Examples removed", true)}>Remove examples</button>}
				</div>
			</Dialog>}
			{notice && !panel && <div className="toast" role="status">
				{notice.text}
				{notice.undo && <button onClick={() => {
					if (notice.undo) setVault(notice.undo);
					setNotice(null);
				}}>Undo</button>}
			</div>}
		</div>
	);
}
