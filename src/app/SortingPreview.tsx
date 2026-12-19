import { useEffect, useRef, useState } from "react";
import { Folder, RotateCcw } from "lucide-react";
import { SiteMark } from "./Brand";
import "./sorting.css";

const groups = [
	{ site: "GitHub", titles: ["React source", "Next.js examples"] },
	{ site: "YouTube", titles: ["NASA live", "Moon landing"] },
	{ site: "Reddit", titles: ["Hiking trails", "Backpacking"] },
];

// Start only when visible. Leave the sorted folders on screen after one pass.
export function SortingPreview() {
	const stage = useRef<HTMLDivElement>(null);
	const [play, setPlay] = useState(0);
	useEffect(() => {
		if (!window.IntersectionObserver) return;
		const observer = new IntersectionObserver(entries => {
			if (entries.some(entry => entry.isIntersecting)) {
				setPlay(1);
				observer.disconnect();
			}
		}, { threshold: 0.55 });
		observer.observe(stage.current!);
		return () => observer.disconnect();
	}, []);

	return <div className="sorting" ref={stage}>
		<div className={play ? "sort-scene playing" : "sort-scene"} key={play}
			role="img" aria-label="Six scattered links come together in LinkVault, then sort into GitHub, YouTube and Reddit folders with two bookmarks each.">
			<div className="loose-links" aria-hidden>
				{groups.flatMap(({ site, titles }) => titles.map(title =>
					<div key={title}><SiteMark site={site} /><span>{title}</span></div>))}
			</div>
			<div className="sort-hub" aria-hidden><img src="/mark.svg" alt="" width={42} height={42} /></div>
			<div className="sorted-links" aria-hidden>
				<div className="sort-caption"><img src="/mark.svg" width={30} height={30} alt="" />LinkVault</div>
				{groups.map(({ site, titles }) => <div className="sorted-folder" key={site}>
					<div className="sorted-icon"><Folder /><SiteMark site={site} size={16} /></div>
					<div><strong>{site}</strong><small>{titles.join(" · ")}</small></div>
					<span>{titles.length}</span>
				</div>)}
			</div>
		</div>
		<button type="button" className="replay" onClick={() => setPlay(value => value + 1)}>
			<RotateCcw size={14} /> Replay sorting
		</button>
	</div>;
}
