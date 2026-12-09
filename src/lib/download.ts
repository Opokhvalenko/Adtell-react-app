/** Saves `blob` as a file named `fileName` through a temporary link. */
export function downloadBlob(blob: Blob, fileName: string): void {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = fileName;
	link.click();
	// Safari and Firefox may still be reading the blob right after click()
	setTimeout(() => URL.revokeObjectURL(url), 0);
}
