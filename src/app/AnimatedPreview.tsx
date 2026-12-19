import { useEffect, useRef, useState, type ReactNode } from "react";
import "./previews.css";

type Props = { description: string; children: ReactNode };

export function AnimatedPreview({ description, children }: Props) {
	const stage = useRef<HTMLDivElement>(null);
	const [playing, setPlaying] = useState(false);

	// Pause the CSS timelines off screen. Resuming keeps every layer in sync.
	useEffect(() => {
		let visible = !window.IntersectionObserver;
		const update = () => setPlaying(visible && !document.hidden);
		const observer = window.IntersectionObserver && new IntersectionObserver(entries => {
			visible = entries.at(-1)?.isIntersecting ?? false;
			update();
		});
		observer?.observe(stage.current!);
		document.addEventListener("visibilitychange", update);
		update();
		return () => {
			observer?.disconnect();
			document.removeEventListener("visibilitychange", update);
		};
	}, []);

	return <div className="animated-preview" ref={stage}>
		<div className={playing ? "preview-scene playing" : "preview-scene"}
			role="img" aria-label={description}>
			{children}
		</div>
	</div>;
}
