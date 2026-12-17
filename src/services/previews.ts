import { parseLink } from "../utils/url.ts";

export function videoId(input: string) {
	const parsed = parseLink(input);
	if (!parsed || parsed.platform !== "YouTube") return null;
	const url = new URL(parsed.url);
	const id = parsed.host === "youtu.be" ? /^\/([^/]+)\/?$/.exec(url.pathname)?.[1]
		: url.pathname === "/watch" ? url.searchParams.get("v")
		: /^\/(?:shorts|live|embed)\/([^/]+)\/?$/.exec(url.pathname)?.[1];
	return id && /^[a-zA-Z0-9_-]{11}$/.test(id) ? id : null;
}

export type Preview = { title: string; author: string; description: string; image?: string };
const maximumImage = 192 * 1024;
const lifetime = 7 * 86400_000;
const timestamps: number[] = [];

async function limitedFetch(url: string, mime: string, max: number, signal: AbortSignal) {
	const res = await fetch(url, {
		signal, credentials: "omit", mode: "cors", redirect: "error",
		referrerPolicy: "no-referrer", cache: "no-store",
	});
	if (!res.ok || !res.body || res.headers.get("content-type")?.split(";")[0] !== mime ||
		Number(res.headers.get("content-length")) > max) throw Error("Preview unavailable");
	const reader = res.body.getReader();
	const bytes = new Uint8Array(max);
	let offset = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) return bytes.slice(0, offset);
		if (offset + value.length > max) { void reader.cancel(); throw Error("Preview too large"); }
		bytes.set(value, offset);
		offset += value.length;
	}
}

export async function fetchPreview(input: string, signal: AbortSignal): Promise<Preview | null> {
	const id = videoId(input);
	if (!id) return null;
	const now = Date.now();
	while (timestamps.length && timestamps[0]! <= now - 60000) timestamps.shift();
	if (timestamps.length >= 10) return null;
	timestamps.push(now);
	const deadline = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
	const url = new URL("https://www.youtube.com/oembed");
	url.search = new URLSearchParams({ format: "json", url: "https://www.youtube.com/watch?v=" + id }).toString();
	try {
		const bytes = await limitedFetch(url.href, "application/json", 16384, deadline);
		const data = JSON.parse(new TextDecoder().decode(bytes));
		const text = (s: unknown, max: number) => typeof s === "string" ? s.trim().slice(0, max) : "";
		const preview: Preview = { title: text(data.title, 200), author: text(data.author_name, 120), description: text(data.description, 400) };
		if (!preview.title || data.type !== "video") return null;
		// Never use provider HTML or make requests to an arbitrary returned URL.
		const imageUrl = "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg";
		if (data.thumbnail_url === imageUrl) {
			try {
				const jpg = await limitedFetch(imageUrl, "image/jpeg", maximumImage, deadline);
				if (jpg[0] === 255 && jpg[1] === 216 && jpg[2] === 255) {
					let binary = "";
					for (let i = 0; i < jpg.length; i += 8192) binary += String.fromCharCode(...jpg.subarray(i, i + 8192));
					preview.image = "data:image/jpeg;base64," + btoa(binary);
				}
			} catch { /* Keep the text if thumbnail loading fails. */ }
		}
		return preview;
	} catch { return null; }
}

// Provider content stays out of backups and long-lived synced snapshots.
// The encrypted bookmark holds a random reference. A cache miss never sends a request.
type Entry = { id: string; scope: string; expires: number; iv: Uint8Array<ArrayBuffer>; bytes: ArrayBuffer };
async function cache<T>(run: (store: IDBObjectStore, finish: (result: T) => void) => void) {
	const db = await new Promise<IDBDatabase>((resolve, reject) => {
		const open = indexedDB.open("LinkVaultPreviews", 1);
		open.onupgradeneeded = () => open.result.createObjectStore("images", { keyPath: "id" }).createIndex("expiry", "expires");
		open.onsuccess = () => resolve(open.result);
		open.onerror = () => reject(open.error);
	});
	try {
		return await new Promise<T>((resolve, reject) => {
			const tx = db.transaction("images", "readwrite");
			let value: T;
			tx.oncomplete = () => resolve(value);
			tx.onabort = () => reject(tx.error);
			run(tx.objectStore("images"), result => { value = result; });
		});
	} finally { db.close(); }
}

export async function savePreview(scope: string, key: CryptoKey, preview: Preview) {
	const id = crypto.randomUUID();
	const iv = crypto.getRandomValues(new Uint8Array(12));
	const encoder = new TextEncoder();
	const bytes = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: encoder.encode("preview:" + scope + id) },
		key, encoder.encode(JSON.stringify(preview)));
	await cache<void>((store) => {
		store.put({ id, scope, expires: Date.now() + lifetime, iv, bytes });
		const keys = store.index("expiry").getAllKeys();
		keys.onsuccess = () => {
			for (const old of keys.result.slice(0, -32)) store.delete(old);
		};
	});
	return id;
}

export async function loadPreview(scope: string, id: string, key: CryptoKey): Promise<Preview | null> {
	const entry = await cache<Entry | undefined>((store, finish) => {
		const read = store.get(id);
		read.onsuccess = () => finish(read.result);
	});
	if (!entry || entry.scope !== scope || entry.expires <= Date.now()) return null;
	const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv: entry.iv,
		additionalData: new TextEncoder().encode("preview:" + scope + id) }, key, entry.bytes);
	const data = JSON.parse(new TextDecoder().decode(decrypted));
	if (typeof data.title !== "string" || typeof data.author !== "string" || typeof data.description !== "string" ||
		(data.image && !/^data:image\/jpeg;base64,[a-zA-Z0-9+/=]+$/.test(data.image))) return null;
	return data;
}

export function cleanPreviews(scope: string, remove?: Set<string>) {
	return cache<void>(store => {
		const cursor = store.openCursor();
		cursor.onsuccess = () => {
			const row = cursor.result;
			if (!row) return;
			const entry: Entry = row.value;
			if (entry.expires <= Date.now() || (scope === entry.scope && (!remove || remove.has(entry.id)))) row.delete();
			row.continue();
		};
	});
}
