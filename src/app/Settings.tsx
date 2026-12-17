import { useState } from "react";
import type { Vault, PreviewDefault } from "../types/vault";
import { changeRule } from "../services/organize";
import { Dialog } from "./dialogs";
import { PolicyLinks } from "./Policies";

type SettingsProps = {
	vault: Vault;
	close: () => void;
	apply: (vault: Vault, message: string) => Promise<void>;
	saveError: string;
	saving: boolean;
};

export function Settings({ vault, close, apply, saveError, saving }: SettingsProps) {
	const [preference, setPreference] = useState<PreviewDefault>(vault.previewDefault ?? "ask");
	const [destinations, setDestinations] = useState(() => new Map(vault.rules.map(rule => [rule.site, rule.folderId])));
	const [clear, setClear] = useState(false);
	return <Dialog title="Settings" close={close}>
		<form className="preferences" inert={saving} onSubmit={event => {
			event.preventDefault();
			let draft: Vault = { ...vault, previewDefault: preference };
			for (const rule of vault.rules) {
				const folder = destinations.get(rule.site);
				if (folder !== undefined && folder !== rule.folderId) draft = changeRule(draft, rule.site, folder);
			}
			const next = clear ? { ...draft, bookmarks: draft.bookmarks.map(({ previewId, ...item }) => item) } : draft;
			void apply(next, "Settings saved");
		}}>
			<h3>Privacy</h3>
			<label>Link previews
				<select value={preference} onChange={e => setPreference(e.target.value as PreviewDefault)}>
					<option value="ask">Ask every time</option>
					<option value="always">Always fetch</option>
					<option value="never">Never fetch</option>
				</select>
			</label>
			<p>Choose a default for new or changed URLs. You can override it on each link. Previews send the video ID and your IP address to YouTube and its image service. Existing bookmarks won’t be fetched.</p>
			{vault.bookmarks.some(b => b.previewId) && <label className="gate-check">
				<input type="checkbox" checked={clear} onChange={e => setClear(e.target.checked)} />
				Remove all saved previews. Keep my titles and notes.
			</label>}
			<h3>Website rules</h3>
			<p>Choose where future bookmarks go. Your saved links stay in their current folders.</p>
			{!vault.rules.length && <small>Rules will appear here when you save links.</small>}
			{vault.rules.map(rule => <label key={rule.site}>
				{rule.site.slice(rule.site.indexOf(":") + 1)}
				<select value={destinations.get(rule.site)}
					onChange={e => setDestinations(new Map(destinations).set(rule.site, e.target.value))}>
					<option value="">Forget rule</option>
					{vault.folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
				</select>
			</label>)}
			<PolicyLinks />
			{saveError && <p className="error" role="alert">{saveError}</p>}
			<div className="actions">
				<button type="button" className="secondary" onClick={close}>Cancel</button>
				<button type="submit" className="primary">Save settings</button>
			</div>
		</form>
	</Dialog>;
}
