import { SiteMark } from "./Brand";
import { useState, useEffect } from "react";
import { loadPreview, type Preview } from "../services/previews";
import { ExternalLink, Pencil, Star, StickyNote } from "lucide-react";
import type { Bookmark } from "../types/bookmark";
import type { Tag } from "../types/tag";
import { exampleCover } from "./examples";

type Props = {
	item: Bookmark;
	scope: string;
	vaultKey: CryptoKey | undefined;
	folder: string;
	tags: (Tag & { color: number })[];
	onEdit: () => void;
	onStar: () => void;
	onTag: (id: string) => void;
};

export function BookmarkCard({ item, folder, tags, onEdit, onStar, onTag, vaultKey, scope }: Props) {
	const [preview, setPreview] = useState<Preview | null>(null);
	useEffect(() => {
		let active = true;
		setPreview(null);
		if (vaultKey && item.previewId) void loadPreview(scope, item.previewId, vaultKey)
			.then(data => { if (active) setPreview(data); }).catch(() => {});
		return () => { active = false; };
	}, [item.previewId, scope, vaultKey]);
	const host = new URL(item.url).hostname.replace(/^www\./, "");
	const cover = exampleCover(item.id, item.url);
	const initial = host[0]?.toUpperCase() ?? "";
	return <article className="card">
		<a className="bookmark" href={item.originalUrl ?? item.url} target="_blank" rel="noopener noreferrer" title={"Open " + item.title}>
			<div aria-hidden="true" className={"cover " + (cover || "auto color" + host.length % 6)}>
				{preview?.image ? <img className="preview-img" src={preview.image} alt="" /> : !cover && <SiteMark site={item.platform} fallback={initial} />}
				{cover === "type" && <span>Aa</span>}
				{cover === "next" && <span>NEXT.js</span>}
				<ExternalLink className="open-link" size={17} />
			</div>
			<div className="details">
				<div className="domain"><SiteMark site={item.platform} size={14} /><span className="truncate">{host}</span>
					{item.notes && <StickyNote aria-label="Has notes" size={14} />}
				</div>
				<h2 className="truncate">{item.title}</h2>
				{preview && <small className="preview-caption truncate" title={preview.description}>{preview.title} · {preview.author}</small>}
			</div>
		</a>
		<div className="card-foot">
			<div className="pills">
				{tags.length ? tags.map((tag) => <button key={tag.id} onClick={() => onTag(tag.id)}
					className={"pill truncate color" + tag.color}>{tag.name}</button>)
					: <small>Untagged</small>}
			</div>
			<span className="list-folder truncate">{folder}</span>
			<button className="icon edit" aria-label={"Edit " + item.title} onClick={onEdit} title="Edit or move"><Pencil /></button>
		</div>
		<button className="icon star" aria-pressed={item.favorite} aria-label={"Favorite " + item.title}
			title={item.favorite ? "Remove from favorites" : "Add to favorites"} onClick={onStar}>
			<Star fill={item.favorite ? "currentColor" : "none"} />
		</button>
	</article>;
}
