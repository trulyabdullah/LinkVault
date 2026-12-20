import { useCallback, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { flushSync } from "react-dom";

type Origin = { x: number; y: number };

let lastPointer: Origin | null = null;
let trackingPointer = false;

function ensurePointerTracking() {
	if (trackingPointer || typeof window === "undefined") return;
	trackingPointer = true;
	window.addEventListener(
		"pointerdown",
		(event) => {
			lastPointer = { x: event.clientX, y: event.clientY };
		},
		{ passive: true, capture: true },
	);
}

export function prefersReducedMotion() {
	return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function spawnIrisOverlay(kind: "unlock" | "lock" | "switch", x: number, y: number, maxRadius: number) {
	document.querySelectorAll(".vt-layer").forEach((el) => el.remove());

	if (kind === "switch") {
		const target = document.querySelector<HTMLElement>(".access-inner");
		target?.animate(
			[
				{ opacity: 0.45, transform: "translate3d(16px, 0, 0) scale(0.985)", filter: "blur(3px)" },
				{ opacity: 1, transform: "translate3d(0, 0, 0) scale(1)", filter: "blur(0px)" },
			],
			{ duration: 300, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
		);
		return;
	}

	const layer = document.createElement("div");
	layer.className = `vt-layer vt-layer-${kind}`;
	layer.setAttribute("aria-hidden", "true");
	layer.style.setProperty("--vt-x", `${Math.round(x)}px`);
	layer.style.setProperty("--vt-y", `${Math.round(y)}px`);
	layer.style.setProperty("--vt-r", `${Math.ceil(maxRadius)}px`);

	const ring = document.createElement("span");
	ring.className = "vt-ring";
	layer.appendChild(ring);
	document.body.appendChild(layer);

	if (kind === "unlock") {
		const app = document.querySelector<HTMLElement>(".app");
		app?.animate(
			[
				{ clipPath: `circle(24px at ${Math.round(x)}px ${Math.round(y)}px)`, filter: "brightness(1.1)" },
				{ clipPath: `circle(${Math.ceil(maxRadius)}px at ${Math.round(x)}px ${Math.round(y)}px)`, filter: "brightness(1)" },
			],
			{ duration: 520, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
		);
		const size = Math.ceil(maxRadius * 2);
		ring.animate(
			[
				{
					width: "28px",
					height: "28px",
					opacity: 0.95,
					transform: "translate(-50%, -50%) scale(1)",
				},
				{
					width: `${size}px`,
					height: `${size}px`,
					opacity: 0,
					transform: "translate(-50%, -50%) scale(1)",
				},
			],
			{ duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)", fill: "forwards" },
		).finished.then(() => layer.remove(), () => layer.remove());
	} else {
		const access = document.querySelector<HTMLElement>(".access");
		access?.animate(
			[
				{ transform: "scale(1.022)", filter: "brightness(0.86)" },
				{ transform: "scale(1)", filter: "brightness(1)" },
			],
			{ duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
		);
		const size = Math.ceil(maxRadius * 2);
		ring.animate(
			[
				{
					width: `${size}px`,
					height: `${size}px`,
					opacity: 0.88,
					transform: "translate(-50%, -50%) scale(1)",
				},
				{
					width: "24px",
					height: "24px",
					opacity: 0,
					transform: "translate(-50%, -50%) scale(1)",
				},
			],
			{ duration: 440, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "forwards" },
		).finished.then(() => layer.remove(), () => layer.remove());
	}
}

/**
 * Commits state synchronously (so locking never retains decrypted DOM and
 * automated assertions stay deterministic), then runs a GPU-composited radial
 * iris aperture reveal with a luminous expanding/contracting edge ring.
 */
export function runVaultTransition(
	update: () => void,
	kind: "unlock" | "lock" | "switch" = "switch",
	origin?: Origin,
) {
	ensurePointerTracking();
	if (typeof window === "undefined" || prefersReducedMotion()) {
		update();
		return;
	}
	const point = origin ?? lastPointer ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 };
	const x = Math.max(0, Math.min(window.innerWidth, point.x));
	const y = Math.max(0, Math.min(window.innerHeight, point.y));
	const maxRadius = Math.hypot(
		Math.max(x, window.innerWidth - x),
		Math.max(y, window.innerHeight - y),
	);

	flushSync(update);
	spawnIrisOverlay(kind, x, y, maxRadius);
}

const MAX_FLIP_ITEMS = 36;
const FLIP_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

/**
 * Smoothly morphs bookmark cards between positions and geometries (FLIP) when
 * toggling Grid/List view, sorting, or changing active filters.
 */
export function useFlipGrid(containerRef: RefObject<HTMLDivElement | null>, key: string) {
	const previousRects = useRef<Map<string, DOMRect>>(new Map());
	const previousKey = useRef(key);
	const captureRef = useRef<() => void>(() => {});

	captureRef.current = () => {
		const container = containerRef.current;
		if (!container || prefersReducedMotion()) {
			previousRects.current.clear();
			return;
		}
		const map = new Map<string, DOMRect>();
		const cards = container.querySelectorAll<HTMLElement>("[data-flip-id]");
		const count = Math.min(cards.length, MAX_FLIP_ITEMS);
		for (let i = 0; i < count; i++) {
			const el = cards[i];
			const id = el?.dataset.flipId;
			if (el && id) map.set(id, el.getBoundingClientRect());
		}
		previousRects.current = map;
	};

	const prepareFlip = useCallback(() => {
		captureRef.current();
	}, []);

	useLayoutEffect(() => {
		const container = containerRef.current;
		if (!container || previousKey.current === key) {
			previousKey.current = key;
			return;
		}
		const isViewToggle = previousKey.current.split("|")[0] !== key.split("|")[0];
		previousKey.current = key;
		if (prefersReducedMotion()) {
			previousRects.current.clear();
			return;
		}

		const prev = previousRects.current;
		previousRects.current = new Map();
		const cards = container.querySelectorAll<HTMLElement>("[data-flip-id]");
		const count = Math.min(cards.length, MAX_FLIP_ITEMS);
		const viewH = window.innerHeight;

		for (let i = 0; i < count; i++) {
			const el = cards[i];
			const id = el?.dataset.flipId;
			if (!el || !id || typeof el.animate !== "function") continue;
			const next = el.getBoundingClientRect();
			if (next.bottom < -160 || next.top > viewH + 160) continue;

			const before = prev.get(id);
			if (before && (Math.abs(before.left - next.left) > 1 || Math.abs(before.top - next.top) > 1 || (isViewToggle && Math.abs(before.width - next.width) > 4))) {
				const dx = before.left - next.left;
				const dy = before.top - next.top;
				const sx = isViewToggle && next.width > 0 ? before.width / next.width : 1;
				const sy = isViewToggle && next.height > 0 ? before.height / next.height : 1;
				const clampS = (v: number) => Math.max(0.5, Math.min(1.8, v));
				const fromScale = isViewToggle ? `scale(${clampS(sx)}, ${clampS(sy)})` : "";
				el.style.transformOrigin = "top left";
				el.animate(
					[
						{ transform: `translate3d(${dx}px, ${dy}px, 0) ${fromScale}`, opacity: isViewToggle ? 0.88 : 1 },
						{ transform: "translate3d(0, 0, 0) scale(1, 1)", opacity: 1 },
					],
					{
						duration: isViewToggle ? 440 : 340,
						delay: Math.min(i * 18, 150),
						easing: FLIP_EASING,
						fill: "backwards",
					},
				);
			} else if (!before && prev.size > 0) {
				el.animate(
					[
						{ opacity: 0.4, transform: "translate3d(0, 12px, 0) scale(0.98)" },
						{ opacity: 1, transform: "translate3d(0, 0, 0) scale(1)" },
					],
					{
						duration: 300,
						delay: Math.min(i * 20, 160),
						easing: FLIP_EASING,
						fill: "backwards",
					},
				);
			}
		}
	}, [containerRef, key]);

	return prepareFlip;
}

/**
 * Updates CSS custom properties (--mx, --my) on the hovered card so a subtle
 * radial spotlight border and surface sheen follows the cursor at 60fps.
 */
export function useSpotlight() {
	const frame = useRef(0);
	const lastCard = useRef<HTMLElement | null>(null);

	const onPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
		if (event.pointerType === "touch" || prefersReducedMotion()) return;
		const target = event.target instanceof Element ? event.target.closest<HTMLElement>(".card") : null;
		const clientX = event.clientX;
		const clientY = event.clientY;
		if (frame.current) cancelAnimationFrame(frame.current);
		frame.current = requestAnimationFrame(() => {
			if (lastCard.current && lastCard.current !== target) {
				lastCard.current.style.setProperty("--spot", "0");
			}
			lastCard.current = target;
			if (!target) return;
			const rect = target.getBoundingClientRect();
			target.style.setProperty("--mx", `${Math.round(clientX - rect.left)}px`);
			target.style.setProperty("--my", `${Math.round(clientY - rect.top)}px`);
			target.style.setProperty("--spot", "1");
		});
	}, []);

	const onPointerLeave = useCallback(() => {
		if (frame.current) cancelAnimationFrame(frame.current);
		if (lastCard.current) {
			lastCard.current.style.setProperty("--spot", "0");
			lastCard.current = null;
		}
	}, []);

	return { onPointerMove, onPointerLeave };
}
