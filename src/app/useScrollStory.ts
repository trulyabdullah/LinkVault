import { useEffect, useRef } from "react";

function range(value: number, start = 0, end = 1) {
	return Math.max(0, Math.min(1, (value - start) / (end - start)));
}

function ease(value: number, start: number, end: number) {
	const t = range(value, start, end);
	return t * t * (3 - 2 * t);
}

// A sticky scene finishes when the bottom of its track meets the viewport.
// Read layout once per frame, then write the animation values together.
export function useScrollStory(steps: number, selectStep: (index: number) => void) {
	const root = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const page = root.current!;
		const opening = page.querySelector<HTMLElement>(".opening")!;
		const hero = opening.querySelector<HTMLElement>(".hero")!;
		const features = page.querySelector<HTMLElement>("#features")!;
		const showcase = features.querySelector<HTMLElement>(".showcase")!;
		const security = page.querySelector<HTMLElement>("#security")!;
		const closing = page.querySelector<HTMLElement>(".closing")!;
		const controls = page.querySelectorAll<HTMLElement>(".hero-copy, .stack-switch");
		const motion = window.matchMedia("(prefers-reduced-motion: no-preference)");
		let frame = 0;
		let lastStep = -1;

		function render() {
			frame = 0;
			const height = window.innerHeight;
			const intro = opening.getBoundingClientRect();
			const stage = features.getBoundingClientRect();
			const seal = security.getBoundingClientRect();
			const end = closing.getBoundingClientRect();
			const distance = document.documentElement.scrollHeight - height;
			// In compact and reduced-motion layouts the scene fills its track.
			const openingTravel = intro.height - hero.offsetHeight;
			const featureTravel = stage.height - showcase.offsetHeight;
			const progress = motion.matches && openingTravel > 1 ? range(-intro.top / openingTravel) : 0;
			const featuresPinned = motion.matches && featureTravel > 1;
			const stepProgress = featuresPinned ? range(-stage.top / featureTravel) : 0;
			const step = Math.min(steps - 1, Math.floor(steps * stepProgress));

			page.style.setProperty("--read", String(range(window.scrollY / Math.max(1, distance))));
			opening.style.setProperty("--open", String(ease(progress, 0, .52)));
			opening.style.setProperty("--leave", String(ease(progress, 0, .34)));
			opening.style.setProperty("--spread", String(ease(progress, .33, .88)));
			opening.style.setProperty("--reveal", String(ease(progress, .58, .93)));
			controls.forEach(element => {
				if (element.inert !== (progress >= .32)) element.inert = progress >= .32;
			});
			if (!featuresPinned) lastStep = -1;
			if (featuresPinned && step !== lastStep) {
				lastStep = step;
				selectStep(step);
			}
			security.style.setProperty("--seal", String(motion.matches ? range((height - seal.top) / (height + seal.height)) : .5));
			closing.style.setProperty("--finish", String(motion.matches ? ease(height - end.top, 0, end.height) : 1));
		}

		const request = () => { if (!frame) frame = requestAnimationFrame(render); };
		const resize = new ResizeObserver(request);
		resize.observe(page);
		window.addEventListener("scroll", request, { passive: true });
		window.addEventListener("resize", request);
		motion.addEventListener("change", request);
		render();
		return () => {
			cancelAnimationFrame(frame);
			window.removeEventListener("scroll", request);
			window.removeEventListener("resize", request);
			motion.removeEventListener("change", request);
			resize.disconnect();
		};
	}, [steps, selectStep]);

	return root;
}
