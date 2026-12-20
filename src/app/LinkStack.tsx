"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { SiteMark } from "./Brand";
import "./stack.css";

const samples = [
	{ site: "Reddit", title: "Weekend hiking trails", cover: "lake" },
	{ site: "YouTube", title: "NASA live streams", cover: "orbit" },
	{ site: "Instagram", title: "ArchDaily architecture", cover: "museum" },
] as const;

// The same three pieces of artwork stay mounted as they trade places.
export function LinkStack({ interactive = false }: { interactive?: boolean }) {
	const [active, setActive] = useState(0);
	const move = (step: number) => setActive(index => (index + step + samples.length) % samples.length);
	const current = samples[active]!;
	return <div className="link-stack">
		<div className="stack-art" aria-hidden="true">
			<svg viewBox="0 0 600 520" className="stack-contours" fill="none">
				{Array.from({ length: 38 }, (_, index) =>
					<ellipse key={index} cx="300" cy="260" rx={308 - index * 2} ry={174 - index * 1.6}
						transform={`rotate(${-69 + index * 4.25} 300 260)`} />)}
			</svg>
			<div className="file-shadow" />
			<div className="file-back" />
			{samples.map(({ site, title, cover }, index) =>
				<div key={site} className={"stack-photo photo-" + cover}
					data-place={(index - active + samples.length) % samples.length}>
					<img src={"/covers/" + cover + ".webp"} alt="" fetchPriority={index === 0 ? "high" : "auto"} />
					<div><SiteMark site={site} size={23} /></div>
					<span className="photo-caption"><b>{site}</b>{title}</span>
				</div>)}
			<div className="file-face">
				<svg className="file-pocket" viewBox="0 0 400 214" preserveAspectRatio="none">
					<defs>
						<linearGradient id="pocket-fill" x1="0" y1="0" x2=".28" y2="1">
							<stop stopColor="#ff9960" />
							<stop offset=".5" stopColor="#ff5726" />
							<stop offset="1" stopColor="#fc370e" />
						</linearGradient>
						<path id="pocket-shape" d="M1 28Q1 2 27 2H130C156 2 154 24 182 24H373Q399 24 399 50V184Q399 210 373 210H27Q1 210 1 184Z"/>
					</defs>
					<use href="#pocket-shape" y="4" fill="#b42509" />
					<use href="#pocket-shape" y="2" fill="#f02e0a" />
					<use href="#pocket-shape" fill="url(#pocket-fill)" stroke="#ffc6a2" strokeOpacity=".65" strokeWidth="1.5" />
				</svg>
				<svg className="file-emblem" viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth="4.3" strokeLinecap="round">
					<path d="M16 13h-4a7 7 0 0 0 0 14h4M24 13h4a7 7 0 0 1 0 14h-4M14 20h12"/>
				</svg>
				<span className="file-lines" />
				<span className="file-code">LV — 00{active + 1}</span>
			</div>
		</div>
		{interactive && <div className="stack-switch" role="group" aria-label="Sample bookmarks">
			<button type="button" aria-label="Previous example" onClick={() => move(-1)}><ArrowLeft size={17} /></button>
			<span aria-live="polite" aria-atomic="true"><SiteMark site={current.site} size={16}/>{current.title}</span>
			<button type="button" aria-label="Next example" onClick={() => move(1)}><ArrowRight size={17} /></button>
		</div>}
	</div>;
}
