import { useLayoutEffect, useRef, useState } from "react";
import { Copy, ExternalLink, FolderInput, Pencil, Star, Trash2 } from "lucide-react";
import { moveBookmark } from "../services/bookmarkService";
import type { Vault } from "../types/vault";
import type { Bookmark } from "../types/bookmark";
import { Dialog } from "./dialogs";
import "./bookmark-menu.css";

export type MenuTarget = { item: Bookmark; x: number; y: number; trigger: HTMLElement };

type Props = {
	target: MenuTarget;
	close: () => void;
	edit: () => void;
	remove: () => void;
	move: () => void;
	star: () => void;
	notify: (text: string) => void;
};

export function BookmarkMenu({ target, close, edit, remove, move, star, notify }: Props) {
	const ref = useRef<HTMLDivElement>(null);
	const { item, trigger, x, y } = target;
	const url = item.originalUrl ?? item.url;

	useLayoutEffect(() => {
		const menu = ref.current!;
		menu.style.left = Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8)) + "px";
		menu.style.top = Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8)) + "px";
		menu.querySelector<HTMLElement>("[role=menuitem]")?.focus({ preventScroll: true });
		function dismiss(event: Event) {
			if (event.target instanceof Node && !menu.contains(event.target)) close();
		}
		document.addEventListener("pointerdown", dismiss);
		window.addEventListener("scroll", dismiss, true);
		window.addEventListener("resize", close);
		window.addEventListener("blur", close);
		return () => {
			document.removeEventListener("pointerdown", dismiss);
			window.removeEventListener("scroll", dismiss, true);
			window.removeEventListener("resize", close);
			window.removeEventListener("blur", close);
		};
	}, [target, close, x, y]);

	async function copy() {
		close();
		trigger.focus({ preventScroll: true });
		try {
			await navigator.clipboard.writeText(url);
			notify("Link copied");
		} catch {
			notify("Couldn’t copy the link. Open Edit bookmark to copy the URL.");
		}
	}

	return <div role="menu" ref={ref} className="bookmark-menu" aria-label={"Actions for " + item.title}
		onKeyDown={event => {
			if (event.key === "Escape" || event.key === "Tab") {
				close();
				trigger.focus({ preventScroll: true });
				return;
			}
			const items = Array.from(ref.current!.querySelectorAll<HTMLElement>("[role=menuitem]"));
			const index = items.indexOf(document.activeElement as HTMLElement);
			const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 :
				event.key === "ArrowDown" ? (index + 1) % items.length :
				event.key === "ArrowUp" ? (index + items.length - 1) % items.length : null;
			if (next !== null) {
				event.preventDefault();
				items[next]?.focus();
			}
		}}>
		<a role="menuitem" tabIndex={-1} href={url} target="_blank" rel="noopener noreferrer" onClick={close}>
			<ExternalLink />Open in new tab
		</a>
		<button role="menuitem" tabIndex={-1} onClick={copy}><Copy />Copy link</button>
		<button role="menuitem" tabIndex={-1} onClick={star}><Star />{item.favorite ? "Remove from favorites" : "Add to favorites"}</button>
		<button role="menuitem" tabIndex={-1} onClick={edit}><Pencil />Edit bookmark</button>
		<button role="menuitem" tabIndex={-1} onClick={move}><FolderInput />Move to folder</button>
		<button role="menuitem" tabIndex={-1} className="remove" onClick={remove}><Trash2 />Delete bookmark</button>
	</div>;
}

export function MoveDialog({ item, vault, apply, close, saving, saveError }: {
	item: Bookmark;
	vault: Vault;
	apply: (next: Vault, message: string) => Promise<void>;
	close: () => void;
	saving: boolean;
	saveError: string;
}) {
	const [folderId, setFolderId] = useState(item.folderId);
	const destination = vault.folders.find(folder => folder.id === folderId);
	return <Dialog title="Move bookmark" close={close}>
		<form inert={saving} onSubmit={event => {
			event.preventDefault();
			if (destination && destination.id !== item.folderId)
				void apply(moveBookmark(vault, item.id, destination.id), "Moved to " + destination.name);
		}}>
			<p>{item.title}</p>
			<label>Folder
				<select data-focus value={folderId} onChange={event => setFolderId(event.target.value)}>
					{vault.folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
				</select>
			</label>
			{vault.folders.length < 2 && <small>Create another folder in the sidebar first.</small>}
			{saveError && <p className="error" role="alert">{saveError}</p>}
			<div className="actions">
				<button type="button" className="secondary" onClick={close}>Cancel</button>
				<button className="primary" disabled={folderId === item.folderId}>Move</button>
			</div>
		</form>
	</Dialog>;
}
