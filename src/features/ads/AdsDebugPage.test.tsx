import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CIRCULAR } from "@/lib/safeJson";
import {
	type DownloadStub,
	nextTask,
	readBlob,
	stubDownload,
} from "@/test/stubDownload";
import AdsDebugPage from "./AdsDebugPage";
import { ADS_DEBUG_TEXT } from "./debugText";

const refreshAds = vi.hoisted(() => vi.fn<() => Promise<void>>());

vi.mock("virtual:ads-module", async () => ({
	...(await vi.importActual<object>("@/test/mocks/virtual-ads-module")),
	refreshAds,
}));

// The preview slots are not under test (they need the ad module and IntersectionObserver)
vi.mock("./DemoSlots", () => ({ default: () => null }));

type LogItem = { ts: number; type: string; payload: unknown };

/** `window.__adslog` is newest-first: the ad modules `unshift` every event. */
function seedLog(...newestFirst: LogItem[]): void {
	window.__adslog = newestFirst;
}

function emit(channel: "ads:prebid" | "ads:gpt", item: LogItem): void {
	act(() => {
		window.dispatchEvent(new CustomEvent(channel, { detail: item }));
	});
}

function rowOf(type: string): HTMLElement {
	const row = screen.getByText(type, { selector: "span" }).closest("li");
	if (!row) throw new Error(`no row for ${type}`);
	return row;
}

function toggleOf(row: HTMLElement): HTMLElement {
	return within(row).getByRole("button", { name: /^(Show|Hide)/ });
}

/** The `<pre>` the row's toggle points at. */
function payloadOf(row: HTMLElement): HTMLElement | null {
	const id = toggleOf(row).getAttribute("aria-controls");
	return id ? document.getElementById(id) : null;
}

function eventRows(): HTMLElement[] {
	return screen
		.getAllByRole("listitem")
		.filter((li) => li.querySelector("pre"));
}

function stubClipboard(writeText: (text: string) => Promise<void>) {
	const fn = vi.fn(writeText);
	Object.assign(navigator, { clipboard: { writeText: fn } });
	return fn;
}

/** A payload that contains itself, as some Prebid objects do. */
function circular(id: string): Record<string, unknown> {
	const looped: Record<string, unknown> = { id };
	looped.self = looped;
	return looped;
}

const originalClipboard = navigator.clipboard;

const AUCTION = { ts: 1, type: "auctionInit", payload: { id: "a1" } };
const BID = { ts: 2, type: "bidResponse", payload: { id: "b1" } };

describe("AdsDebugPage", () => {
	let download: DownloadStub | undefined;

	beforeEach(() => {
		window.__adslog = [];
	});
	afterEach(() => {
		download?.restore();
		download = undefined;
		delete window.__adslog;
		Object.assign(navigator, { clipboard: originalClipboard });
	});

	it("a failed Refresh is shown in the page, and a working one clears it", async () => {
		render(<AdsDebugPage />);

		refreshAds.mockRejectedValueOnce(new Error("Prebid queue did not run"));
		fireEvent.click(screen.getByRole("button", { name: "Refresh bids" }));
		expect(await screen.findByRole("alert")).toHaveTextContent(
			ADS_DEBUG_TEXT.runFailed,
		);

		refreshAds.mockResolvedValueOnce();
		fireEvent.click(
			await screen.findByRole("button", { name: "Refresh bids" }),
		);
		await waitFor(() =>
			expect(screen.queryByRole("alert")).not.toBeInTheDocument(),
		);
	});

	describe("rows keep their identity", () => {
		it("an opened row stays open on the same payload when a live event arrives", () => {
			seedLog(BID, AUCTION);
			render(<AdsDebugPage />);
			fireEvent.click(toggleOf(rowOf("auctionInit")));

			emit("ads:prebid", { ts: 3, type: "bidWon", payload: { id: "w1" } });

			const row = rowOf("auctionInit");
			expect(toggleOf(row)).toHaveAttribute("aria-expanded", "true");
			expect(payloadOf(row)).toHaveTextContent('"id": "a1"');
			expect(toggleOf(rowOf("bidWon"))).toHaveAttribute(
				"aria-expanded",
				"false",
			);
		});

		it("two identical events are two rows that open on their own", () => {
			seedLog(AUCTION, { ...AUCTION });
			render(<AdsDebugPage />);
			const toggles = screen.getAllByRole("button", { name: /^Show/ });
			expect(toggles).toHaveLength(2);

			fireEvent.click(toggles[0]);

			expect(toggles[0]).toHaveAttribute("aria-expanded", "true");
			expect(toggles[1]).toHaveAttribute("aria-expanded", "false");
			expect(toggles[0].getAttribute("aria-controls")).not.toBe(
				toggles[1].getAttribute("aria-controls"),
			);
		});

		it("an opened row stays open when the filter still matches it", () => {
			seedLog(BID, AUCTION);
			render(<AdsDebugPage />);
			fireEvent.click(toggleOf(rowOf("auctionInit")));

			fireEvent.change(screen.getByRole("textbox"), {
				target: { value: "auction" },
			});

			expect(screen.queryByText("bidResponse")).not.toBeInTheDocument();
			expect(payloadOf(rowOf("auctionInit"))).toHaveTextContent('"id": "a1"');
		});

		it("a circular payload opens as JSON instead of crashing the page", () => {
			seedLog({ ts: 1, type: "bidResponse", payload: circular("c1") });
			render(<AdsDebugPage />);

			fireEvent.click(toggleOf(rowOf("bidResponse")));

			expect(payloadOf(rowOf("bidResponse"))).toHaveTextContent(
				`"self": "${CIRCULAR}"`,
			);
		});
	});

	it("one circular payload does not spoil Copy JSON and Export for the others", async () => {
		seedLog({ ts: 2, type: "bidResponse", payload: circular("c1") }, AUCTION);
		const writeText = stubClipboard(() => Promise.resolve());
		download = stubDownload();
		render(<AdsDebugPage />);

		fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));
		fireEvent.click(screen.getByRole("button", { name: "Export" }));

		await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
		const exported = await readBlob(download.createUrl.mock.calls[0][0]);
		for (const json of [writeText.mock.calls[0][0], exported]) {
			expect(JSON.parse(json)).toEqual([
				{
					ts: 2,
					type: "bidResponse",
					payload: { id: "c1", self: CIRCULAR },
					src: "prebid",
				},
				{ ...AUCTION, src: "prebid" },
			]);
		}
	});

	describe("copy", () => {
		it("a refused clipboard says so instead of failing silently", async () => {
			seedLog(AUCTION);
			stubClipboard(() => Promise.reject(new Error("denied")));
			render(<AdsDebugPage />);

			fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));

			expect(await screen.findByText("Failed to copy")).toBeInTheDocument();
		});

		it("a row copy without a clipboard API says so", async () => {
			seedLog(AUCTION);
			Object.assign(navigator, { clipboard: undefined });
			render(<AdsDebugPage />);

			fireEvent.click(
				within(rowOf("auctionInit")).getByRole("button", { name: /^Copy/ }),
			);

			expect(await screen.findByText("Failed to copy")).toBeInTheDocument();
		});

		it("Copy JSON writes only the shown events, as the ad modules logged them", async () => {
			seedLog(BID, AUCTION);
			const writeText = stubClipboard(() => Promise.resolve());
			render(<AdsDebugPage />);
			fireEvent.change(screen.getByRole("textbox"), {
				target: { value: "bid" },
			});

			fireEvent.click(screen.getByRole("button", { name: "Copy JSON" }));

			await waitFor(() => expect(writeText).toHaveBeenCalledOnce());
			expect(JSON.parse(writeText.mock.calls[0][0])).toEqual([
				{ ...BID, src: "prebid" },
			]);
		});
	});

	describe("export", () => {
		it("downloads the shown events and frees the URL only after the click", async () => {
			seedLog(BID, AUCTION);
			download = stubDownload("blob:events");
			render(<AdsDebugPage />);

			fireEvent.click(screen.getByRole("button", { name: "Export" }));

			expect(download.clicked).toHaveLength(1);
			expect(download.clicked[0].download).toMatch(/^ads-events-\d+\.json$/);
			expect(download.revokeUrl).not.toHaveBeenCalled();
			await nextTask();
			expect(download.revokeUrl).toHaveBeenCalledWith("blob:events");

			const json = await readBlob(download.createUrl.mock.calls[0][0]);
			expect(JSON.parse(json)).toEqual([
				{ ...BID, src: "prebid" },
				{ ...AUCTION, src: "prebid" },
			]);
		});
	});

	describe("empty, limit, pause and clear", () => {
		it("tells «nothing yet» from «nothing matches», and has nothing to export", () => {
			render(<AdsDebugPage />);
			expect(screen.getByText(/No events yet/)).toBeInTheDocument();
			expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
			expect(screen.getByRole("button", { name: "Copy JSON" })).toBeDisabled();

			emit("ads:prebid", AUCTION);
			fireEvent.change(screen.getByRole("textbox"), {
				target: { value: "nothing-like-this" },
			});

			expect(screen.getByText(ADS_DEBUG_TEXT.noMatch)).toBeInTheDocument();
			expect(screen.queryByText(/No events yet/)).not.toBeInTheDocument();
		});

		it("a live event at the limit pushes out the oldest row", () => {
			const log = Array.from({ length: 100 }, (_, i) => ({
				ts: 100 - i,
				type: `event${100 - i}`,
				payload: {},
			}));
			seedLog(...log);
			render(<AdsDebugPage />);
			fireEvent.change(screen.getByRole("combobox"), {
				target: { value: "100" },
			});

			emit("ads:prebid", { ts: 101, type: "event101", payload: {} });

			const rows = eventRows();
			expect(rows).toHaveLength(100);
			expect(rows[0]).toHaveTextContent("event101");
			expect(screen.queryByText("event1", { selector: "span" })).toBeNull();
		});

		it("the source checkboxes hide and show rows and the counts follow", () => {
			seedLog(
				{ ts: 2, type: "gpt:slotOnload", payload: {} },
				{ ts: 1, type: "auctionInit", payload: {} },
			);
			render(<AdsDebugPage />);
			expect(screen.getByText(ADS_DEBUG_TEXT.total(2))).toBeInTheDocument();

			fireEvent.click(screen.getByRole("checkbox", { name: "GPT" }));

			expect(screen.queryByText("gpt:slotOnload")).not.toBeInTheDocument();
			expect(rowOf("auctionInit")).toBeInTheDocument();
			expect(screen.getByText(ADS_DEBUG_TEXT.total(1))).toBeInTheDocument();
			expect(screen.getByText(ADS_DEBUG_TEXT.gptCount(0))).toBeInTheDocument();
		});

		it("keeps only the newest events up to the limit", () => {
			const log = Array.from({ length: 120 }, (_, i) => ({
				ts: 120 - i,
				type: `event${120 - i}`,
				payload: { id: String(120 - i) },
			}));
			seedLog(...log);
			render(<AdsDebugPage />);

			fireEvent.change(screen.getByRole("combobox"), {
				target: { value: "100" },
			});

			const rows = eventRows();
			expect(rows).toHaveLength(100);
			expect(rows[0]).toHaveTextContent("event120");
			expect(rows[99]).toHaveTextContent("event21");
		});

		it("skips a live event without an object detail instead of throwing", () => {
			// jsdom reports a throwing listener as a window «error» event
			const errors: unknown[] = [];
			const onError = (e: ErrorEvent) => {
				errors.push(e.error);
				e.preventDefault();
			};
			window.addEventListener("error", onError);
			try {
				render(<AdsDebugPage />);

				act(() => {
					window.dispatchEvent(new CustomEvent("ads:prebid"));
					window.dispatchEvent(
						new CustomEvent("ads:prebid", { detail: "text" }),
					);
					window.dispatchEvent(new Event("ads:gpt"));
				});

				expect(errors).toEqual([]);
				expect(screen.getByText(/No events yet/)).toBeInTheDocument();
			} finally {
				window.removeEventListener("error", onError);
			}
		});

		it("skips log entries that are not objects and fixes an unknown source", () => {
			// Not what the type allows: a foreign script could still put it there
			Object.assign(window, {
				__adslog: [
					null,
					"text",
					{ ts: 1, type: "bidResponse", payload: {}, src: "elsewhere" },
				],
			});
			render(<AdsDebugPage />);

			expect(eventRows()).toHaveLength(1);
			expect(rowOf("bidResponse")).toHaveTextContent(ADS_DEBUG_TEXT.prebid);
			expect(screen.getByText(ADS_DEBUG_TEXT.total(1))).toBeInTheDocument();
		});

		it("numbers live events once under StrictMode: every row stays its own", () => {
			render(
				<StrictMode>
					<AdsDebugPage />
				</StrictMode>,
			);

			emit("ads:prebid", { ts: 1, type: "auctionInit", payload: {} });
			emit("ads:prebid", { ts: 2, type: "bidResponse", payload: {} });
			fireEvent.click(toggleOf(rowOf("auctionInit")));

			expect(eventRows()).toHaveLength(2);
			expect(toggleOf(rowOf("bidResponse"))).toHaveAttribute(
				"aria-expanded",
				"false",
			);
			const ids = eventRows().map((row) =>
				toggleOf(row).getAttribute("aria-controls"),
			);
			expect(new Set(ids).size).toBe(2);
		});

		it("ignores events while paused and takes them again after resume", () => {
			render(<AdsDebugPage />);
			fireEvent.click(screen.getByRole("button", { name: "Live: on" }));

			emit("ads:gpt", { ts: 1, type: "gpt:slotRenderEnded", payload: {} });
			expect(
				screen.queryByText("gpt:slotRenderEnded", { selector: "span" }),
			).toBeNull();

			fireEvent.click(screen.getByRole("button", { name: "Live: paused" }));
			emit("ads:gpt", { ts: 2, type: "gpt:slotOnload", payload: {} });
			expect(rowOf("gpt:slotOnload")).toBeInTheDocument();
		});

		// Row numbers never repeat, so «arrives closed» holds by construction; this guards Clear itself
		it("Clear empties the list, and the next event arrives closed", () => {
			seedLog(AUCTION);
			render(<AdsDebugPage />);
			fireEvent.click(toggleOf(rowOf("auctionInit")));

			fireEvent.click(screen.getByRole("button", { name: "Clear" }));
			expect(screen.getByText(/No events yet/)).toBeInTheDocument();

			emit("ads:prebid", AUCTION);
			expect(toggleOf(rowOf("auctionInit"))).toHaveAttribute(
				"aria-expanded",
				"false",
			);
		});
	});
});
