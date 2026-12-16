export function downloadFile(file: Blob, filename: string) {
	const link = document.createElement("a");
	const url = URL.createObjectURL(file);
	try {
		link.download = filename;
		link.href = url;
		document.body.append(link);
		link.click();
	} finally {
		link.remove();
		// Give the browser time to start reading before releasing the URL.
		window.setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
}
