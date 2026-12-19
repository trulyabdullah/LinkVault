import { AnimatedPreview } from "./AnimatedPreview";
import { SiteMark } from "./Brand";
import "./sorting.css";

const groups = [
	{ site: "GitHub", titles: ["React source", "Next.js examples"] },
	{ site: "YouTube", titles: ["NASA live", "Moon landing"] },
	{ site: "Reddit", titles: ["Hiking trails", "Backpacking"] },
];

export function SortingPreview() {
	return <AnimatedPreview description="Six scattered links come together in LinkVault, then sort into GitHub, YouTube and Reddit folders with two bookmarks each.">
		<div className="sorting-demo">
			<svg className="sort-tracks" viewBox="0 0 500 380" fill="none" preserveAspectRatio="none">
				{["M122 64 Q245 52 250 190", "M380 316 Q255 328 250 190",
					"M378 64 Q405 184 250 190", "M120 316 Q95 196 250 190",
					"M78 190 Q164 145 250 190", "M422 190 Q336 235 250 190"].map(d =>
					<g key={d}><path d={d}/><path d={d} pathLength="100" /></g>)}
			</svg>
			<div className="loose-links">
				{groups.flatMap(({ site, titles }) => titles.map(title =>
					<div key={title}><SiteMark site={site} /><span>{title}</span></div>))}
			</div>
			<div className="sort-wave" />
			<div className="sort-hub"><img src="/mark.svg" alt="" width={52} height={52} /></div>
			<div className="sorted-links">
				{groups.map(({ site, titles }) => <div className="sorted-folder" key={site}>
					<div className="folder-art">
						<div className="folder-paper" /><div className="folder-paper" />
						<div className="folder-face"><SiteMark site={site} size={30} /></div>
					</div>
					<strong>{site}</strong><small>{titles.length} links</small>
				</div>)}
			</div>
		</div>
	</AnimatedPreview>;
}
