import { afterEach, describe, expect, it } from "vitest";
import {
	type DownloadStub,
	nextTask,
	readBlob,
	stubDownload,
} from "@/test/stubDownload";
import { downloadBlob } from "./download";

describe("downloadBlob", () => {
	let stub: DownloadStub | undefined;
	afterEach(() => stub?.restore());

	it("clicks a link to the blob with the file name and leaves nothing in the page", async () => {
		stub = stubDownload("blob:file");
		const blob = new Blob(["{}"], { type: "application/json" });

		downloadBlob(blob, "events.json");

		expect(stub.clicked).toHaveLength(1);
		const [link] = stub.clicked;
		expect(link.download).toBe("events.json");
		expect(link.href).toBe("blob:file");
		expect(link.isConnected).toBe(false);
		expect(await readBlob(stub.createUrl.mock.calls[0][0])).toBe("{}");
	});

	it("revokes the URL only after the click task", async () => {
		stub = stubDownload("blob:file");

		downloadBlob(new Blob(["x"]), "x.txt");

		expect(stub.revokeUrl).not.toHaveBeenCalled();
		await nextTask();
		expect(stub.revokeUrl).toHaveBeenCalledWith("blob:file");
	});
});
