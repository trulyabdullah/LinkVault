import { Bookmark, Check, Cloud, MousePointer2, Plus, Search, StickyNote, Tag } from "lucide-react";
import { AnimatedPreview } from "./AnimatedPreview";
import { SiteMark } from "./Brand";
import { exampleVault } from "./examples";
import "./encryption.css";

const searchItems = exampleVault().bookmarks.filter(({ id }) =>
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
				{searchItems.map(item => <div key={item.id} className={"search-match " + item.id}>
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

function VaultDial() {
	return <div className="vault-dial">
		<div className="dial-pulse" />
		<div className="dial-track" /><div className="dial-ticks" />
		<div className="dial-orbit" />
		<div className="vault-lock">
			<svg viewBox="0 0 100 120" fill="none">
				<defs>
					<linearGradient id="clasp" x2="1" y2="0">
						<stop stopColor="#e64454"/><stop offset=".22" stopColor="white"/>
						<stop offset=".7" stopColor="#ffa8a8"/><stop offset=".9" stopColor="#fff"/><stop offset="1" stopColor="#ac1226"/>
					</linearGradient>
					<linearGradient id="padlock" x2=".38" y2="1">
						<stop stopColor="#ff7385"/><stop offset=".38" stopColor="#fa1937"/>
						<stop offset=".85" stopColor="#9c051a"/><stop offset="1" stopColor="#d3132e"/>
					</linearGradient>
				</defs>
				<path className="lock-shackle" d="M25 62V41a25 25 0 0 1 50 0v21" stroke="url(#clasp)" strokeWidth="11" />
				<rect x="6" y="52" width="88" height="62" rx="15" fill="url(#padlock)" stroke="#ff97a2" strokeWidth="1.5"/>
				<path d="M9 73q37 15 82-9v-2q-4-9-13-9H22Q9 53 9 67Z" fill="#fff" opacity=".1"/>
				<path d="M45 84a9 9 0 1 1 10 0l2 12H43Z" fill="#34040b" stroke="#ff6479"/>
			</svg>
		</div>
	</div>;
}

// Illustrative data only. The public page never needs a vault or any keys.
const ciphertext = ["9a 6e d4 7b 3f 81 c2", "4f 32 90 1a 0c 86 bd", "de 7b 8c f4 b5 92 ac", "8b 5d fa 91 74 03 d7"];

export function EncryptionPreview() {
	return <AnimatedPreview description="A bookmark is encrypted on your device. The cloud receives an encrypted copy, while your passphrase stays on your device.">
		<div className="encryption-demo">
			<div className="cipher-track"><span className="incoming" /><span className="outgoing" /></div>
			<VaultDial />
			<div className="cipher-card plain-link">
				<SiteMark site="YouTube" size={25} />
				<div><small>On your device</small>NASA live streams</div>
			</div>
			<div className="cipher-card sealed-link">
				<Cloud size={24} />
				<div><small>Encrypted for sync</small>
					<code>{ciphertext.map(row => <span key={row}>{row}</span>)}</code>
				</div>
			</div>
		</div>
	</AnimatedPreview>;
}
