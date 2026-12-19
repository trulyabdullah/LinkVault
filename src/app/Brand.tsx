export function Brand() {
	return <a className="logo" href="/" aria-label="LinkVault home">
		<img width="36" height="36" src="/mark.svg" alt="" />LinkVault
	</a>;
}

// One local sprite keeps individual site names out of network requests.
const marks = new Map([
	["GitHub", "github"], ["Google", "google"], ["YouTube", "youtube"],
	["Instagram", "instagram"], ["Reddit", "reddit"], ["ChatGPT", "openai"],
	["LinkedIn", "linkedin"], ["X (Twitter)", "x"], ["Amazon", "amazon"], ["Gemini", "googlegemini"],
]);

export function SiteMark({ site, size = 18, fallback }: { site: string; size?: number; fallback?: string }) {
	const icon = marks.get(site);
	return icon ? <svg aria-hidden="true" className="site-mark" width={size} height={size} viewBox="0 0 24 24">
		<use href={"/brands.svg#" + icon} />
	</svg> : fallback ? <span>{fallback}</span> : null;
}
