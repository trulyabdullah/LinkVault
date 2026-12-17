import { useState } from "react";
import { ArrowRight, ArrowUpRight, Check, FolderClosed, LockKeyhole, Menu, Play, Plus, Search, ShieldCheck, X } from "lucide-react";
import { Brand, SiteMark } from "./Brand";
import { PolicyLinks } from "./Policies";
import { exampleVault } from "./examples";
import "./landing.css";

const platforms = ["YouTube", "GitHub", "Instagram", "Reddit", "ChatGPT", "LinkedIn"];
const features = [
	["Automatic folders", "Paste a link and it goes into its site’s folder. Pick a folder for an unfamiliar site and LinkVault remembers it next time."],
	["Tags and notes", "Keep related links together across folders. Add a note to remember why you saved each one."],
	["Quick search", "Find a bookmark by title, site, note or tag. Search runs right on your device."],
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

function FeaturePreview() {
	const [active, setActive] = useState(0);
	const [sample] = useState(exampleVault);
	const tag = sample.tags.find(item => item.name === "Design")!;
	const examples = sample.bookmarks.filter(item => {
		if (active === 0) return item.platform === "GitHub";
		if (active === 1) return item.tagIds.includes(tag.id);
		return item.title.includes("NASA");
	});
	return <section className="showcase section-block" id="features" aria-label="Features">
		<div>
			<div className="kicker">Features</div>
			<h2>From saved<br />to found<span>.</span></h2>
			<div className="feature-options">
				{features.map(([title, description], index) =>
					<div key={title}>
						<button onClick={() => setActive(index)} aria-pressed={index === active} aria-controls="feature-preview">
							<small>0{index + 1}</small>{title}<ArrowUpRight size={20} />
						</button>
						{index === active && <p>{description}</p>}
					</div>)}
			</div>
		</div>
		<div className="preview-stage" id="feature-preview">
			<div className="sample" key={active} aria-live="polite">
				<div className="sample-field">
					<Search size={17} />{["github.com/facebook/react", "#Design", "NASA"][active]}
				</div>
				<div className="sample-label">
					{active === 0 ? <><FolderClosed size={18} /> GitHub</> : active === 1 ? "Tagged with Design" : "Search results"}
					<small>{examples.length}</small>
				</div>
				{examples.map(item => <div key={item.id} className="sample-link">
					<SiteMark site={item.platform} size={24} />
					<div className="truncate">{item.title}<small>{item.notes || new URL(item.url).host}</small></div>
					<Check size={16} />
				</div>)}
			</div>
		</div>
	</section>;
}

export function Landing() {
	const [menuOpen, setMenuOpen] = useState(false);
	return <div className="landing" id="home">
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
			<section className="hero">
				<div className="hero-copy">
					<div className="eyebrow"><ShieldCheck size={17} /> End-to-end encrypted</div>
					<h1>All your links.<br />One vault<span>.</span></h1>
					<p>Save links from anywhere. LinkVault sorts them by site and keeps them private across your devices.</p>
					<div className="hero-actions">
						<StartLink />
						<a className="cta outline" href="#demo"><Play size={16} /> Try demo</a>
					</div>
				</div>
				<img className="sculpture" src="/links.webp" width="1402" height="1122" fetchPriority="high" alt="" />
			</section>
			<section className="platforms" aria-label="Sites with automatic folders">
				{platforms.map(name => <div key={name} className={"platform " + name}>
					<SiteMark site={name} size={29} />{name === "Reddit" ? "reddit" : name}
				</div>)}
			</section>
			<FeaturePreview />
			<section className="security section-block" id="security">
				<div className="lock-art" aria-hidden="true"><LockKeyhole size={52} strokeWidth={1.25}/></div>
				<div>
					<div className="kicker">Security</div>
					<h2>Only you hold<br />the key<span>.</span></h2>
					<p>Your links, tags and notes are encrypted on your device. If you turn on sync, LinkVault sends an encrypted copy to the cloud. Your passphrase stays with you.</p>
					<a href="/privacy">Read our privacy policy <ArrowUpRight size={16} /></a>
				</div>
			</section>
			<section className="faq section-block" id="faq">
				<div>
					<div className="kicker">FAQ</div>
					<h2>Questions<span>?</span></h2>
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
				<h2>One place for every link<span>.</span></h2>
				<StartLink />
			</div>
		</main>
		<footer><Brand /><PolicyLinks /><a href="#home">Back to top ↑</a></footer>
	</div>;
}
