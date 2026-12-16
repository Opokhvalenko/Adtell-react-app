import { type Mock, vi } from "vitest";

export type DownloadStub = {
	/** Anchors whose `click()` ran (jsdom cannot navigate, so the click is caught here). */
	clicked: HTMLAnchorElement[];
	createUrl: Mock<(blob: Blob) => string>;
	revokeUrl: Mock<(url: string) => void>;
	restore: () => void;
};

/** jsdom has no `URL.createObjectURL`: stubs it, its revoke and the anchor click for a download test. */
export function stubDownload(url = "blob:test"): DownloadStub {
	const original = {
		create: URL.createObjectURL,
		revoke: URL.revokeObjectURL,
	};
	const clicked: HTMLAnchorElement[] = [];
	const createUrl = vi.fn((_blob: Blob) => url);
	const revokeUrl = vi.fn((_url: string) => {});
	URL.createObjectURL = createUrl;
	URL.revokeObjectURL = revokeUrl;
	const click = vi
		.spyOn(HTMLAnchorElement.prototype, "click")
		.mockImplementation(function (this: HTMLAnchorElement) {
			clicked.push(this);
		});
	return {
		clicked,
		createUrl,
		revokeUrl,
		restore: () => {
			URL.createObjectURL = original.create;
			URL.revokeObjectURL = original.revoke;
			click.mockRestore();
		},
	};
}

/** The text of a jsdom Blob (it has no `text()`, and Node's `Response` does not know it). */
export function readBlob(blob: Blob): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result));
		reader.onerror = () => reject(reader.error);
		reader.readAsText(blob);
	});
}

/** Lets the task queue run once, e.g. a `setTimeout(…, 0)` revoke. */
export function nextTask(): Promise<void> {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The bytes of a jsdom Blob: `readBlob` decodes them as text, which drops a leading BOM. */
export function readBytes(blob: Blob): Promise<Uint8Array> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => {
			const { result } = reader;
			if (result instanceof ArrayBuffer) resolve(new Uint8Array(result));
			else reject(new TypeError("not an ArrayBuffer"));
		};
		reader.onerror = () => reject(reader.error);
		reader.readAsArrayBuffer(blob);
	});
}

/** UTF-8 byte order mark the backend puts before the CSV header (Excel reads Cyrillic with it). */
export const BOM = [0xef, 0xbb, 0xbf] as const;

/** The CSV body the backend sends: BOM + the lines joined with CRLF. */
export function csvBytes(lines: readonly string[]): Uint8Array {
	const text = new TextEncoder().encode(lines.join("\r\n"));
	return new Uint8Array([...BOM, ...text]);
}

/**
 * A mocked export answer. Node's `Response.blob()` is a Node Blob jsdom's `FileReader` rejects,
 * so `blob()` gives a jsdom Blob of the same bytes.
 */
export function csvResponse(
	bytes: Uint8Array,
	headers: Record<string, string> = {},
	status = 200,
): Response {
	const res = new Response(bytes, {
		status,
		headers: { "content-type": "text/csv; charset=utf-8", ...headers },
	});
	Object.defineProperty(res, "blob", {
		value: () => Promise.resolve(new Blob([bytes])),
	});
	return res;
}
