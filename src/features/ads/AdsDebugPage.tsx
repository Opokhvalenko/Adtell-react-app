import React from "react";
import { Button } from "@/components/ui/Button";
import CopyButton from "@/components/ui/CopyButton";
import { cn } from "@/lib/cn";
import { downloadBlob } from "@/lib/download";
import { safeStringify } from "@/lib/safeJson";
import DemoSlots from "./DemoSlots";
import {
	ADS_DEBUG_LIMITS,
	type AdsDebugLimit,
	DEFAULT_LIMIT,
	exportFileName,
	ADS_DEBUG_TEXT as T,
} from "./debugText";

type Src = "prebid" | "gpt";

/** One event as the ad modules logged it; this is what Copy JSON and Export write. */
type DebugEvt = {
	ts: number;
	type: string;
	payload: unknown;
	src: Src;
};

/** `seq` is the row's identity: the list grows at the top, so an index would move under an open row. */
type Row = { seq: number; evt: DebugEvt };

type RawEvt = {
	ts?: number;
	type?: string;
	event?: string;
	payload?: unknown;
	src?: Src;
};

const CHANNELS: ReadonlyArray<{ name: string; src: Src }> = [
	{ name: "ads:prebid", src: "prebid" },
	{ name: "ads:gpt", src: "gpt" },
];

const fmtTime = (n: number): string =>
	new Date(n).toLocaleTimeString(undefined, { hour12: false });
const inferSrc = (t: string): Src =>
	t.startsWith("gpt") || t.includes("slot") ? "gpt" : "prebid";

function toEvt(e: RawEvt, src?: Src): DebugEvt {
	const type =
		(typeof e.type === "string" && e.type) ||
		(typeof e.event === "string" && e.event) ||
		"unknown";
	return {
		ts: typeof e.ts === "number" ? e.ts : Date.now(),
		type,
		payload: "payload" in e ? e.payload : e,
		src: src ?? (isSrc(e.src) ? e.src : inferSrc(type)),
	};
}

function isSrc(value: unknown): value is Src {
	return CHANNELS.some((c) => c.src === value);
}

/**
 * Only objects can be events: anything else in the log or a `detail` is skipped.
 * The fields are not checked here; `toEvt` is the one place that checks each of them.
 */
function asRawEvt(value: unknown): RawEvt | null {
	return typeof value === "object" && value !== null ? value : null;
}

/** The log the ad modules keep (newest first), without entries that are not objects. */
function readLog(): RawEvt[] {
	const log: unknown = window.__adslog;
	if (!Array.isArray(log)) return [];
	return log.flatMap((item) => asRawEvt(item) ?? []);
}

function toLimit(value: string): AdsDebugLimit {
	return ADS_DEBUG_LIMITS.find((n) => n === Number(value)) ?? DEFAULT_LIMIT;
}

export default function AdsDebugPage() {
	const idPrefix = React.useId();
	const nextSeq = React.useRef(0);
	const [rows, setRows] = React.useState<Row[]>(() => {
		// Newest first, as the modules `unshift`: the oldest gets the smallest number.
		// The log is capped (modules/adsLog.js), so in a long session the numbers start again
		// from the cap on each visit: they order the rows on screen, not count every event.
		const raw = readLog();
		nextSeq.current = raw.length;
		return raw
			.slice(0, DEFAULT_LIMIT)
			.map((e, i) => ({ seq: raw.length - 1 - i, evt: toEvt(e) }));
	});
	const [live, setLive] = React.useState(true);
	const [limit, setLimit] = React.useState<AdsDebugLimit>(DEFAULT_LIMIT);
	const [query, setQuery] = React.useState("");
	const [srcOn, setSrcOn] = React.useState<Record<Src, boolean>>({
		prebid: true,
		gpt: true,
	});
	const [busy, setBusy] = React.useState<"req" | "refresh" | null>(null);
	const [failed, setFailed] = React.useState(false);
	const [expanded, setExpanded] = React.useState<Record<number, boolean>>({});

	React.useEffect(() => {
		if (!live) return;
		const listeners = CHANNELS.map(({ name, src }) => {
			const listener = (e: Event) => {
				const detail = asRawEvt(e instanceof CustomEvent ? e.detail : null);
				if (!detail) return;
				// Numbered here, not in the updater: StrictMode calls updaters twice
				const row = { seq: nextSeq.current++, evt: toEvt(detail, src) };
				setRows((prev) => [row, ...prev].slice(0, limit));
			};
			window.addEventListener(name, listener);
			return { name, listener };
		});
		return () => {
			for (const { name, listener } of listeners)
				window.removeEventListener(name, listener);
		};
	}, [live, limit]);

	const run = async (
		kind: "req" | "refresh",
		action: "requestAndDisplay" | "refreshAds",
	) => {
		setBusy(kind);
		setFailed(false);
		try {
			const m = await import("virtual:ads-module");
			await m[action]?.();
		} catch {
			// Shown in the page instead of an unhandled rejection
			setFailed(true);
		} finally {
			setBusy(null);
		}
	};
	const changeLimit = (value: string) => {
		const next = toLimit(value);
		setLimit(next);
		setRows((prev) => prev.slice(0, next));
	};
	const clearAll = () => {
		setRows([]);
		setExpanded({});
	};

	const filtered = React.useMemo(() => {
		const needle = query.toLowerCase();
		return rows.filter(
			({ evt }) =>
				srcOn[evt.src] && (!needle || evt.type.toLowerCase().includes(needle)),
		);
	}, [rows, srcOn, query]);
	const shownEvents = React.useMemo(
		() => filtered.map(({ evt }) => evt),
		[filtered],
	);
	const counts = React.useMemo(() => {
		const gpt = shownEvents.filter((e) => e.src === "gpt").length;
		return { total: shownEvents.length, gpt, prebid: shownEvents.length - gpt };
	}, [shownEvents]);

	const nothingShown = shownEvents.length === 0;
	const exportJson = () =>
		downloadBlob(
			new Blob([safeStringify(shownEvents)], { type: "application/json" }),
			exportFileName(Date.now()),
		);

	return (
		<div className="max-w-6xl mx-auto space-y-5">
			<header className="flex items-center justify-between gap-3">
				<h1 tabIndex={-1} className="text-2xl font-semibold focus:outline-none">
					{T.title}
				</h1>
				<div className="flex items-center gap-2 text-xs">
					<span className="rounded-full px-2 py-1 bg-accent-solid text-on-accent">
						{T.total(counts.total)}
					</span>
					<span className="rounded-full px-2 py-1 bg-surface-2">
						{T.prebidCount(counts.prebid)}
					</span>
					<span className="rounded-full px-2 py-1 bg-surface-2">
						{T.gptCount(counts.gpt)}
					</span>
				</div>
			</header>

			{failed && (
				<p role="alert" className="text-sm text-danger">
					{T.runFailed}
				</p>
			)}

			{/* The advertiser shell has no ad slots: these are what "Request & display" fills */}
			<DemoSlots />

			<div className="rounded-card border border-border bg-surface p-4">
				<div className="flex flex-wrap items-center gap-3">
					<Button
						variant="primary"
						onClick={() => run("req", "requestAndDisplay")}
						disabled={busy !== null}
					>
						{busy === "req" ? T.requesting : T.request}
					</Button>
					<Button
						onClick={() => run("refresh", "refreshAds")}
						disabled={busy !== null}
					>
						{busy === "refresh" ? T.refreshing : T.refresh}
					</Button>

					<div className="mx-2 hidden sm:block h-6 w-px bg-border" />

					<Button
						variant={live ? "primary" : "secondary"}
						aria-pressed={live}
						onClick={() => setLive((v) => !v)}
						title={T.liveTitle}
					>
						{live ? T.liveOn : T.livePaused}
					</Button>

					<Button onClick={clearAll}>{T.clear}</Button>
					<CopyButton
						text={() => safeStringify(shownEvents)}
						label={T.copyAll}
						title={T.copyAllTitle}
						disabled={nothingShown}
					/>
					<Button
						onClick={exportJson}
						title={T.exportTitle}
						disabled={nothingShown}
					>
						{T.export}
					</Button>

					<div className="ml-auto flex flex-wrap items-center gap-3">
						<div className="flex items-center gap-2">
							{CHANNELS.map(({ src }) => (
								<label
									key={src}
									className="inline-flex items-center gap-2 text-sm"
								>
									<input
										type="checkbox"
										checked={srcOn[src]}
										onChange={(e) =>
											setSrcOn((s) => ({ ...s, [src]: e.target.checked }))
										}
										// The forms plugin paints a checked box with currentColor; a plain bg-surface hid the tick
										className="rounded border-border text-accent focus:ring-accent bg-surface checked:bg-current"
									/>
									<span>{src === "gpt" ? T.gpt : T.prebid}</span>
								</label>
							))}
						</div>

						<input
							aria-label={T.filterLabel}
							placeholder={T.filterPlaceholder}
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							className="h-10 w-56 rounded-card border border-border bg-surface px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
						/>

						<label className="flex items-center gap-2 text-sm">
							<span>{T.limit}</span>
							<select
								value={limit}
								onChange={(e) => changeLimit(e.target.value)}
								className="h-10 rounded-card border border-border bg-surface pl-3 pr-8 focus:outline-none focus:ring-2 focus:ring-accent"
							>
								{ADS_DEBUG_LIMITS.map((n) => (
									<option key={n} value={n}>
										{n}
									</option>
								))}
							</select>
						</label>
					</div>
				</div>
			</div>

			<ul className="rounded-card border border-border bg-surface divide-y divide-border">
				{rows.length === 0 ? (
					<li className="p-4 text-sm text-muted">
						{T.emptyLead}
						<code className="px-1 rounded bg-surface-2">{T.emptyHint}</code>
						{T.emptyEnd}
					</li>
				) : (
					nothingShown && (
						<li className="p-4 text-sm text-muted">{T.noMatch}</li>
					)
				)}

				{filtered.map(({ seq, evt }) => {
					const isOpen = Boolean(expanded[seq]);
					const payloadId = `${idPrefix}-payload-${seq}`;
					return (
						<li key={seq} className="p-3">
							<div className="flex items-center justify-between gap-3">
								<div className="flex items-center gap-2">
									<span className="font-mono text-xs text-muted">
										{fmtTime(evt.ts)}
									</span>
									<span
										className={cn(
											"inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
											evt.src === "gpt"
												? "bg-surface-2 text-fg"
												: "bg-accent-soft text-accent-ink",
										)}
									>
										{evt.src === "gpt" ? T.gpt : T.prebid}
									</span>
									<span className="text-sm font-semibold">{evt.type}</span>
								</div>

								<div className="flex items-center gap-2">
									<CopyButton
										size="sm"
										text={() => safeStringify(evt.payload)}
										aria-label={T.copyPayload(evt.type)}
									/>
									<Button
										size="sm"
										onClick={() =>
											setExpanded((s) => ({ ...s, [seq]: !s[seq] }))
										}
										aria-expanded={isOpen}
										aria-controls={payloadId}
										aria-label={
											isOpen ? T.hidePayload(evt.type) : T.showPayload(evt.type)
										}
									>
										{isOpen ? T.hide : T.show}
									</Button>
								</div>
							</div>

							<pre
								id={payloadId}
								className={cn(
									"mt-2 max-h-64 overflow-auto rounded-lg border text-xs",
									"border-border bg-surface",
									isOpen ? "p-3" : "p-0 h-0 overflow-hidden border-0",
								)}
							>
								{isOpen ? safeStringify(evt.payload) : null}
							</pre>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
