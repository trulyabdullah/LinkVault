const button = document.querySelector("button");
const help = document.querySelector("#help");
const status = document.querySelector("[role=status]");

// activeTab grants temporary access only when the user opens this popup.
async function connect() {
	const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
	const origin = new URL(tab.url).origin;
	if (!["https://linkvault-736.pages.dev", "http://localhost:3000"].includes(origin)) return;
	const target = { tabId: tab.id };
	const [check] = await chrome.scripting.executeScript({
		target,
		func: site => location.origin === site && document.querySelector("dialog[open] [data-linkvault-import]")?.dataset.linkvaultImport,
		args: [origin],
	});
	if (!check.result) return;

	help.textContent = "Share all bookmark titles and URLs with " + origin +
		" for review? Your browser bookmarks stay unchanged.";
	button.disabled = false;
	button.onclick = async () => {
		button.disabled = true;
		try {
			const links = [];
			const stack = await chrome.bookmarks.getTree();
			while (stack.length) {
				const node = stack.pop();
				if (node.url) links.push({ title: node.title || "", url: node.url });
				if (node.children) for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
			}
			// Re-check both the origin and the exact open dialog after reading bookmarks.
			const [sent] = await chrome.scripting.executeScript({
				target,
				func: (site, token, entries) => {
					if (location.origin !== site ||
						document.querySelector("dialog[open] [data-linkvault-import]")?.dataset.linkvaultImport !== token) return false;
					window.postMessage({ type: "linkvault-import", token, entries }, site);
					return true;
				},
				args: [origin, check.result, links],
			});
			status.textContent = sent.result ? "Review your bookmarks in LinkVault." : "Reopen the LinkVault import dialog and try again.";
		} catch {
			status.textContent = "Couldn’t send bookmarks. Try importing an HTML file instead.";
		}
	};
}

connect().catch(() => { help.textContent = "Open Import bookmarks on linkvault-736.pages.dev, then try again."; });
