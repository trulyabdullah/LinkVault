import { useScrollStory } from "./useScrollStory";
import { LinkStack } from "./LinkStack";
import { SortingPreview } from "./SortingPreview";
import { TagsPreview, SearchPreview, ImportPreview, EncryptionPreview } from "./FeaturePreviews";
import { useState } from "react";
import { ArrowDown, ArrowRight, ArrowUpRight, Menu, Play, Plus, LockKeyhole, X } from "lucide-react";
import { Brand, SiteMark } from "./Brand";
import { PolicyLinks } from "./Policies";
import "./landing.css";

const platforms = ["YouTube", "GitHub", "Instagram", "X (Twitter)", "Reddit", "ChatGPT", "Amazon", "LinkedIn", "Gemini"];
const features = [
	{
		title: "Automatic folders",
		description: "Paste a link or import your browser bookmarks. LinkVault groups them by website and puts unfamiliar imports in Unsorted.",
		Preview: SortingPreview,
	},
	{
		title: "Tags and notes",
		description: "Keep related links together across folders. Add a note to remember why you saved each one.",
		Preview: TagsPreview,
	},
	{
		title: "Quick search",
		description: "Find a bookmark by title, site, note or tag. Search runs right on your device.",
		Preview: SearchPreview,
	},
	{
		title: "Import bookmarks",
		description: "Import directly from Chrome or Edge on desktop with the LinkVault extension, or choose a bookmarks HTML file. Review your links before saving.",
		Preview: ImportPreview,
	},
];
const questions = [
	["Can I use LinkVault without an account?", "Yes. Create a vault with a passphrase and keep it in this browser. Export an encrypted backup before clearing your site data or switching devices."],
	["What can I save?", "Any HTTP or HTTPS link, from a GitHub project to a Reddit thread. Each bookmark lives in one folder and can have multiple tags."],
	["How do I sync across devices?", "Sign in with Google and choose Cloud vault. On another device, sign in with the same account, choose Cloud vault and enter your vault passphrase. Browser-only vaults stay separate."],
	["What if I forget my passphrase?", "Set up a recovery key and keep it somewhere safe. Without your passphrase or a recovery key, we can’t unlock your bookmarks, even if you’re signed in with Google."],
];

function StartLink() {
	return <a className="cta solid" href="#signup">Get started <ArrowRight size={19} /></a>;
}

function FeaturePreview({ active, select }: { active: number; select: (index: number) => void }) {
	const { Preview } = features[active]!;
	return <section id="features" aria-label="Features">
		<div className="showcase section-block">
			<div>
				<div className="kicker">01 / Features</div>
				<h2>From saved<br />to found<span>.</span></h2>
				<div className="feature-options">
					{features.map(({ title, description }, index) =>
						<div key={title}>
							<button onClick={() => select(index)} aria-pressed={index === active} aria-controls="feature-preview">
								<small>0{index + 1}</small>{title}<ArrowUpRight size={20} />
							</button>
							{index === active && <p>{description}</p>}
						</div>)}
				</div>
			</div>
			<div className="preview-stage" id="feature-preview">
				<span className="frame-label" aria-hidden="true">LV — 0{active + 1} / 04</span>
				<Preview />
				<div className="frame-meter" aria-hidden="true">
					{features.map(({ title }, index) => <i key={title} className={index === active ? "now" : ""} />)}
				</div>
			</div>
		</div>
	</section>;
}

export function Landing() {
	const [menuOpen, setMenuOpen] = useState(false);
	const [active, setActive] = useState(0);
	const page = useScrollStory(features.length, setActive);
	return <div ref={page} className="landing" id="home">
		<header className="mast" onKeyDown={event => {
			if (event.key === "Escape" && menuOpen) {
				setMenuOpen(false);
				event.currentTarget.querySelector("button")?.focus();
			}
		}} onBlur={event => {
			if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
		}}>
			<Brand />
			<div className="entry">
				<a href="#login">Log in</a>
				<a href="#signup" className="cta outline">Sign up <ArrowUpRight size={16} /></a>
				<button className="menu-toggle" aria-label="Navigation menu" aria-expanded={menuOpen}
					aria-controls="landing-menu" onClick={() => setMenuOpen(!menuOpen)}>
					{menuOpen ? <X /> : <Menu />}
				</button>
			</div>
			<nav aria-label="Main" id="landing-menu" className={menuOpen ? "expanded" : ""}
				onClick={() => setMenuOpen(false)}>
				<a href="#features">Features</a>
				<a href="#security">Security</a>
				<a href="#faq">FAQ</a>
			</nav>
		</header>
		<main>
			<section className="opening">
				<div className="hero">
					<div className="hero-field" aria-hidden="true" />
					<div className="hero-copy">
						<div className="eyebrow"><LockKeyhole size={15} /> End-to-end encrypted bookmarks</div>
						<h1>Where did I<br />save that link<span>?</span></h1>
						<p>Tabs, posts, videos, threads. Save them in one private library that sorts your links by website.</p>
						<div className="hero-actions">
							<StartLink />
							<a className="cta outline" href="#demo"><Play size={15} fill="currentColor" /> Try demo</a>
						</div>
					</div>
					<div className="stack-stage">
						<LinkStack interactive />
					</div>
					<div className="unpacked" aria-hidden="true">
						<h2>One place for every link<span>.</span></h2>
						<span>Sorted by website</span>
					</div>
					<a className="scroll-hint" href="#features"><ArrowDown size={16} /> Explore features</a>
				</div>
			</section>
			<section className="platforms" aria-label="Sites with automatic folders">
				{platforms.map(name => <div key={name} className={"platform " + (name === "X (Twitter)" ? "twitter" : name)}>
					<SiteMark site={name} size={29} />{name === "Reddit" ? "reddit" : name === "X (Twitter)" ? "Twitter" : name}
				</div>)}
			</section>
			<FeaturePreview active={active} select={setActive} />
			<section className="security section-block" id="security">
				<div className="security-film" aria-hidden="true">
					{Array.from({ length: 30 }, (_, i) => <i key={i}/>)}
				</div>
				<EncryptionPreview />
				<div>
					<div className="kicker">02 / Security</div>
					<h2>Only you hold<br />the key<span>.</span></h2>
					<p>Your links, tags and notes are encrypted on your device. If you turn on sync, LinkVault sends an encrypted copy to the cloud. Your passphrase stays with you.</p>
					<a href="/privacy">Read our privacy policy <ArrowUpRight size={16} /></a>
				</div>
			</section>
			<section className="faq section-block" id="faq">
				<div>
					<div className="kicker">03 / FAQ</div>
					<h2>Good to know<span>.</span></h2>
				</div>
				<div>
					{questions.map(([question, answer]) =>
						<details key={question}>
							<summary>{question}<Plus size={19} /></summary>
							<p>{answer}</p>
						</details>)}
				</div>
			</section>
			<div className="closing">
				<h2>Give your links<br />a home.</h2>
				<div className="closing-mark" aria-hidden="true" />
				<StartLink />
			</div>
		</main>
		<footer><Brand /><PolicyLinks /><a href="#home">Back to top ↑</a></footer>
	</div>;
}
