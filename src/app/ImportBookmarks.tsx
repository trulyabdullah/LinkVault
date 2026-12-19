import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowRight, FileUp, Folder, Puzzle, ShieldCheck } from "lucide-react";
import type { Vault } from "../types/vault";
import { planImport, readBookmarkHTML, type ImportedLink } from "../services/bookmarkImport";
import { Dialog } from "./dialogs";
import "./import.css";

type Props = {
	vault: Vault;
	mode: "demo" | "cloud" | "local";
	close: () => void;
	saving: boolean;
	saveError: string;
	apply: (next: Vault, message: string, showAll: boolean) => Promise<void>;
};

type Plan = ReturnType<typeof planImport>;

export function ImportBookmarks({ vault, mode, close, saving, saveError, apply }: Props) {
	const [plan, setPlan] = useState<Plan | null>(null);
	const [error, setError] = useState("");
	const [reading, setReading] = useState(false);
	const filePicker = useRef<HTMLInputElement>(null);
	const [token] = useState(() => crypto.randomUUID());

	const review = useCallback((links: ImportedLink[]) => {
		setError("");
		if (!links.length) return setError("No bookmarks found. Choose a browser bookmarks export.");
		const batch = planImport(vault, links);
		// Cloud saves hex-encode an encrypted snapshot in a 24 MiB request.
		if (mode === "cloud" && new Blob([JSON.stringify(batch.next)]).size > 12 * 1024 * 1024 - 1024) {
			return setError("The combined vault is too large to sync. Choose fewer bookmarks or import into a browser-only vault.");
		}
		setPlan(batch);
	}, [mode, vault]);

	useEffect(() => {
		if (plan || reading) return;
		function receive(event: MessageEvent) {
			if (event.source !== window || event.origin !== location.origin ||
				event.data?.type !== "linkvault-import" || event.data.token !== token) return;
			const entries = event.data.entries;
			if (!Array.isArray(entries) || !entries.every(item =>
				typeof item?.url === "string" && typeof item?.title === "string")) return;
			review(entries);
		}
		window.addEventListener("message", receive);
		return () => window.removeEventListener("message", receive);
	}, [plan, reading, token, review]);

	async function readFile(file: File) {
		setError("");
		if (file.size > 50 * 1024 * 1024) return setError("Choose a bookmarks HTML file smaller than 50 MB.");
		if (!/\.html?$/i.test(file.name)) return setError("Choose a bookmarks HTML file exported by your browser.");
		setReading(true);
		try {
			review(readBookmarkHTML(await file.text()));
		} catch {
			setError("This file couldn’t be read. Try exporting your bookmarks again.");
		} finally {
			setReading(false);
		}
	}

	return <Dialog title={plan ? "Review bookmarks" : "Import bookmarks"} close={close}>
		<div className="import-body" inert={saving}>
			{!plan ? <>
				<p>LinkVault sorts links by website, follows your folder rules and puts unfamiliar sites in <strong>Unsorted</strong>.</p>
				<button className="import-source" data-focus type="button" disabled={reading}
					onClick={() => filePicker.current?.click()}>
					<FileUp size={23} />
					<span>{reading ? "Reading bookmarks…" : "Choose bookmarks HTML"}<small>From Chrome, Edge, Firefox or Safari</small></span>
					<ArrowRight size={17} />
				</button>
				<input type="file" ref={filePicker} hidden accept=".html,.htm,text/html" aria-label="Bookmarks HTML file"
					onChange={event => {
						const file = event.target.files?.[0];
						event.target.value = "";
						if (file) void readFile(file);
					}} />
				<details>
					<summary>How do I export my bookmarks?</summary>
					<p>In Chrome or Edge, open the bookmarks or favorites manager. Open its menu and select Export bookmarks or Export favorites. Choose the saved HTML file above.</p>
					<p>In Firefox, use Manage bookmarks → Import and Backup → Export Bookmarks to HTML. In Safari, export your bookmarks as HTML.</p>
				</details>
				<details className="direct-import" data-linkvault-import={reading ? undefined : token}>
					<summary><Puzzle size={18} /> Import directly from this browser</summary>
					<p>On desktop Chrome or Edge, use the optional LinkVault Import extension. It reads titles and URLs only when you ask.</p>
					<ol>
						<li><a href="/linkvault-import.zip" download>Download the extension</a> and unzip it.</li>
						<li>Open <code>chrome://extensions</code> or <code>edge://extensions</code>. Enable Developer mode, select Load unpacked and choose the unzipped folder.</li>
						<li>Keep this dialog open. Click LinkVault Import in your browser’s extensions menu, then Send bookmarks for review.</li>
					</ol>
					<p>You can remove the extension after importing.</p>
				</details>
			</> : <>
				<p role="status">{plan.added} new · {plan.duplicates} {plan.duplicates === 1 ? "duplicate" : "duplicates"} · {plan.invalid} unsupported</p>
				{plan.added ? <ul className="import-folders">
					{plan.destinations.map(({ id, name, items }) => <li key={id}>
						<details>
							<summary><Folder size={17} /><span className="truncate">{name}</span><strong>+{items.length}</strong></summary>
							{items.slice(0, 50).map(item => <div className="import-item" key={item.id}>
								<div className="truncate">{item.title}</div>
								<small className="truncate">{item.originalUrl}</small>
							</div>)}
							{items.length > 50 && <small>Showing the first 50 of {items.length} bookmarks.</small>}
						</details>
					</li>)}
				</ul> : <p>Nothing new to import. Only unique HTTP and HTTPS links can be added.</p>}
				<p>Existing bookmarks stay unchanged. Duplicates and unsupported links are skipped.</p>
			</>}
			<div className="import-privacy"><ShieldCheck size={18} />
				<span>{mode === "demo" ? "Demo only. Imported links disappear when you exit or refresh."
					: mode === "cloud" ? "Sorting happens here. Only the encrypted vault syncs after you confirm."
					: "Links stay in this browser. They’re encrypted when you confirm."} No previews are fetched.</span>
			</div>
			{(error || saveError) && <p role="alert" className="error">{error || saveError}</p>}
			{plan && <div className="actions">
				<button className="secondary" onClick={() => setPlan(null)}>Back</button>
				<button className="primary" disabled={!plan.added || saving}
					onClick={() => apply(plan.next, "Imported " + plan.added + (plan.added === 1 ? " bookmark" : " bookmarks"), true)}>
					{saving ? "Importing…" : "Import " + plan.added + (plan.added === 1 ? " bookmark" : " bookmarks")}
				</button>
			</div>}
		</div>
	</Dialog>;
}
