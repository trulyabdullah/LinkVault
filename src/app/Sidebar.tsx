import { Brand } from "./Brand";
import { ChevronDown, Import, Settings, Bookmark, Ellipsis, Folder, Info, Monitor, Plus, ShieldCheck, Star, Tag } from "lucide-react";
import { useMemo } from "react";
import type { Vault } from "../types/vault";
import type { Collection } from "../services/organize";
import { libraryViews } from "../services/library";
import type { Panel } from "./dialogs";

export type Selection = { kind: "view" | Collection; id: string };

const icons = { bookmarks: Bookmark, star: Star, untagged: Tag };
const groups = ["folders", "tags"] as const;

type Props = {
	vault: Vault;
	demo: boolean;
	cloud: boolean;
	current: Selection;
	collapsed: Record<Collection, boolean>;
	toggle: (group: Collection) => void;
	activeTags: string[];
	choose: (selection: Selection) => void;
	open: (panel: Panel) => void;
};

export function Sidebar({ vault, current, choose, open, demo, cloud, collapsed, toggle, activeTags }: Props) {
	const counts = useMemo(() => {
		const folders = new Map<string, number>();
		const tags = new Map<string, number>();
		for (const bookmark of vault.bookmarks) {
			folders.set(bookmark.folderId, (folders.get(bookmark.folderId) ?? 0) + 1);
			for (const id of bookmark.tagIds) tags.set(id, (tags.get(id) ?? 0) + 1);
		}
		return { folders, tags };
	}, [vault.bookmarks]);
	return <nav className="sidebar" aria-label="Library">
		<Brand />
		<div className="nav-scroll">
			{libraryViews.map(({ name, matches, icon }) => {
				const Icon = icons[icon];
				return <button key={name} className="nav-row" aria-pressed={current.kind === "view" && current.id === name}
					onClick={() => choose({ kind: "view", id: name })}>
					<Icon size={18} />{name}<span className="total">{vault.bookmarks.filter(matches).length}</span>
				</button>;
			})}
			{groups.map((group) => {
				const folders = group === "folders";
				const noun = folders ? "folder" : "tag";
				return <section key={group}>
					<div className="section-title">
						<button className="section-toggle" aria-expanded={!collapsed[group]} onClick={() => toggle(group)}>
							{folders ? "Folders" : "Tags"} <ChevronDown size={15} />
						</button>
						<button className="icon" aria-label={"New " + noun} onClick={() => open({ kind: "name", group })}><Plus /></button>
					</div>
					{!collapsed[group] && vault[group].map(({ id, name }, index) => {
						const count = counts[group].get(id) ?? 0;
						return <div key={id} className="nav-item">
							<button className="nav-row" aria-pressed={folders ? current.kind === group && current.id === id : activeTags.includes(id)}
								onClick={() => choose({ kind: group, id })}>
								{folders ? <Folder size={18} className={"folder color" + index % 6} />
									: <span className={"tag-dot color" + index % 6} />}
								<span className="truncate">{name}</span><span className="total">{count}</span>
							</button>
							<button className="icon manage" aria-label={"Manage " + name + " " + noun}
								onClick={() => open({ kind: "name", group, id })}><Ellipsis /></button>
						</div>;
					})}
					{!collapsed[group] && !vault[group].length && <button className="nav-row" onClick={() => open({ kind: "name", group })}>Create a {noun}</button>}
				</section>;
			})}
		</div>
		<button className="nav-row settings-link" onClick={() => open({ kind: "import" })}><Import size={17} /> Import bookmarks</button>
		<button className="nav-row settings-link" onClick={() => open({ kind: "settings" })}><Settings size={17} /> Settings</button>
		<button className="session" onClick={() => open({ kind: "session" })}>
			{demo ? <><Monitor size={19} /><span>Demo session<small>Resets on refresh</small></span></>
				: <><ShieldCheck size={20} /><span>{cloud ? "Cloud vault" : "Local vault"}<small>Security &amp; backups</small></span></>}
			<Info size={16} />
		</button>
	</nav>;
}
