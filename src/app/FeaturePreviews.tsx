import { ArrowRight, Bookmark, Check, Cloud, Folder, MousePointer2, Plus, Puzzle, Search, StickyNote, Tag } from "lucide-react";
import { AnimatedPreview } from "./AnimatedPreview";
import { SiteMark } from "./Brand";
import { exampleVault } from "./examples";
import "./encryption.css";
import "./importPreview.css";

const sampleLinks = exampleVault().bookmarks.filter(({ id }) =>
	["example-react", "example-mountains", "example-space"].includes(id));

export function TagsPreview() {
	return <AnimatedPreview description="A Reddit bookmark for weekend hiking trails gets two tags, Travel and Outdoors, and a note to look for a lake view.">
		<div className="example-panel tag-preview">
			<div className="hiking-banner">
				<div className="mountain-view" />
				<div className="flag-bookmark"><Bookmark size={19} /></div>
				<div className="example-row">
					<SiteMark site="Reddit" size={26} />
					<div>Weekend hiking trails<small>reddit.com/r/hiking</small></div>
				</div>
			</div>
			<div className="tag-editor">
				<div className="preview-label"><Tag size={15} />Tags</div>
				<div className="preview-tags">
					<span>Travel</span><span>Outdoors</span>
					<div className="tag-add"><Plus size={16} /></div>
					<div className="demo-pointer"><MousePointer2 size={26} fill="white" /></div>
				</div>
				<div className="preview-label"><StickyNote size={15} />Note</div>
				<div className="note-field"><span>Find a trail with a lake view.</span></div>
			</div>
			<div className="saved-note"><Check size={16} strokeWidth={3} /> Bookmark saved</div>
		</div>
	</AnimatedPreview>;
}

export function SearchPreview() {
	return <AnimatedPreview description="Typing NASA filters three bookmarks down to NASA live streams on YouTube.">
		<div className="example-panel search-preview">
			<div className="query-bar"><Search size={20} /><span>NASA</span><small>1 result</small></div>
			<div className="search-results">
				{sampleLinks.map(item => <div key={item.id} className={"search-match " + item.id}>
					<div className="example-row">
						<div className="result-thumb"><SiteMark site={item.platform} size={19} /></div>
						<div>{item.title}<small>{new URL(item.url).hostname.replace(/^www\./, "")}</small></div>
					</div>
				</div>)}
			</div>
			<div className="search-cover">
				<div className="star-field" /><div className="planet" />
				<div className="sunrise" /><div className="shooting-star" />
			</div>
		</div>
	</AnimatedPreview>;
}

export function ImportPreview() {
	return <AnimatedPreview description="The LinkVault Import extension sends three sample browser bookmarks for review. After confirmation, they’re saved in GitHub, Reddit and YouTube folders.">
		<div className="example-panel import-preview">
			<div className="browser-bar">
				<div className="browser-dots" />
				<span>Bookmarks</span>
				<div className="extension-icon"><Puzzle size={17} /></div>
			</div>
			<div className="review-heading">
				<img src="/mark.svg" width="22" height="22" alt="" />Review bookmarks
			</div>
			<div className="import-list">
				{sampleLinks.map(item => <div key={item.id} className="import-entry">
					<SiteMark site={item.platform} size={20} />
					<span className="truncate">{item.title}</span>
					<Bookmark size={15} />
					<small><Folder size={14} />{item.platform}</small>
				</div>)}
			</div>
			<div className="import-result">
				<span>Import {sampleLinks.length} bookmarks</span>
				<span><Check size={16} /> {sampleLinks.length} bookmarks imported</span>
			</div>
			<div className="extension-popup">
				<strong><img src="/mark.svg" width="21" height="21" alt="" />LinkVault Import</strong>
				<span>Send bookmarks for review <ArrowRight size={15} /></span>
			</div>
			<MousePointer2 className="import-pointer" size={25} fill="white" />
		</div>
	</AnimatedPreview>;
}

export function EncryptionPreview() {
	return <AnimatedPreview description="LinkVault encrypts the bookmark on your device. Only the encrypted copy goes to the cloud when you sync.">
		<div className="encryption-demo">
			<div className="cipher-card plain-link">
				<SiteMark site="YouTube" size={25} />
				<div><small>On your device</small>NASA live streams</div>
			</div>
			<div className="encryption-seal">
				<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round">
					<path className="lock-shackle" d="M7 11V8a5 5 0 0 1 10 0v3" />
					<rect x="4" y="11" width="16" height="11" rx="3" />
					<path d="M12 15.5v2" />
				</svg>
			</div>
			<div className="cipher-card sealed-link">
				<Cloud size={25} />
				<div><small>Encrypted for sync</small>
					<code><span>9a 6e d4 7b 3f 81 c2</span></code>
				</div>
			</div>
		</div>
	</AnimatedPreview>;
}
