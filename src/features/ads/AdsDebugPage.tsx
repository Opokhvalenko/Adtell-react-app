import React from "react";
import DemoSlots from "./DemoSlots";

type Src = "prebid" | "gpt";
const PREBID: Src = "prebid";
const GPT: Src = "gpt";

/** Shown when «Request & display» or «Refresh bids» fails (Prebid did not load or answer). */
export const RUN_FAILED_TEXT =
	"The ad module did not answer. Reload the page to try again.";

type AdsEvt = {
	ts: number;
	type: string;
	payload: unknown;
	src?: Src;
};

type RawEvt = {
	ts?: number;
	type?: string;
	event?: string;
	payload?: unknown;
	src?: Src;
};

function hasId(p: unknown): p is { id?: string | number } {
	return typeof p === "object" && p !== null && "id" in p;
}
function payloadId(p: unknown): string {
	return hasId(p) && p.id != null ? String(p.id) : "";
}
const fmtTime = (n: number) =>
	new Date(n).toLocaleTimeString(undefined, { hour12: false });
const inferSrc = (t: string): Src =>
	t.startsWith("gpt") || t.includes("slot") ? "gpt" : "prebid";

function toEvt(e: RawEvt): AdsEvt {
	const type =
		(typeof e.type === "string" && e.type) ||
		(typeof e.event === "string" && e.event) ||
		"unknown";
	const payload = "payload" in e ? e.payload : e;
	return {
		ts: typeof e.ts === "number" ? e.ts : Date.now(),
		type,
		payload,
		src: e.src ?? inferSrc(type),
	};
}

export default function AdsDebugPage() {
	const initial: AdsEvt[] = React.useMemo(() => {
		const raw = window.__adslog ?? [];
		return raw.map((e) => toEvt(e as RawEvt));
	}, []);

	const [events, setEvents] = React.useState<AdsEvt[]>(initial);
	const [live, setLive] = React.useState(true);
	const [limit, setLimit] = React.useState(500);
	const [query, setQuery] = React.useState("");
	const [srcOn, setSrcOn] = React.useState<{ prebid: boolean; gpt: boolean }>({
		prebid: true,
		gpt: true,
	});
	const [busy, setBusy] = React.useState<"req" | "refresh" | null>(null);
	const [failed, setFailed] = React.useState(false);
	const [expanded, setExpanded] = React.useState<Record<string, boolean>>({});
	const [copied, setCopied] = React.useState(false);

	React.useEffect(() => {
		if (!live) return;

		const onPrebid = (e: Event) => {
			const detail = (e as CustomEvent<RawEvt>).detail;
			const log = { ...toEvt(detail), src: PREBID };
			setEvents((prev) => [log, ...prev].slice(0, limit));
		};

		const onGpt = (e: Event) => {
			const detail = (e as CustomEvent<RawEvt>).detail;
			const log = { ...toEvt(detail), src: GPT };
			setEvents((prev) => [log, ...prev].slice(0, limit));
		};

		window.addEventListener("ads:prebid", onPrebid as EventListener);
		window.addEventListener("ads:gpt", onGpt as EventListener);
		return () => {
			window.removeEventListener("ads:prebid", onPrebid as EventListener);
			window.removeEventListener("ads:gpt", onGpt as EventListener);
		};
	}, [live, limit]);

	React.useEffect(() => {
		setEvents((prev) => prev.slice(0, limit));
	}, [limit]);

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
	const request = () => run("req", "requestAndDisplay");
	const refresh = () => run("refresh", "refreshAds");
	const clearAll = () => {
		setEvents([]);
		setExpanded({});
	};
	const copyAll = async () => {
		await navigator.clipboard.writeText(JSON.stringify(filtered, null, 2));
		setCopied(true);
		setTimeout(() => setCopied(false), 1200);
	};
	const exportJson = () => {
		const blob = new Blob([JSON.stringify(filtered, null, 2)], {
			type: "application/json",
		});
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `ads-events-${Date.now()}.json`;
		a.click();
		URL.revokeObjectURL(url);
	};

	const filtered = React.useMemo(() => {
		return events.filter((e) => {
			const src = e.src ?? inferSrc(e.type);
			if (!srcOn[src]) return false;
			if (query && !e.type.toLowerCase().includes(query.toLowerCase()))
				return false;
			return true;
		});
	}, [events, srcOn, query]);

	const counts = React.useMemo(() => {
		let prebid = 0;
		let gpt = 0;
		for (const e of filtered)
			(e.src ?? inferSrc(e.type)) === "gpt" ? gpt++ : prebid++;
		return { total: filtered.length, prebid, gpt };
	}, [filtered]);

	return (
		<div className="max-w-6xl mx-auto space-y-5">
			<header className="flex items-center justify-between gap-3">
				<h1 className="text-2xl font-semibold">Ad events (Prebid &amp; GPT)</h1>
				<div className="flex items-center gap-2 text-xs">
					<span className="rounded-full px-2 py-1 bg-accent-solid text-on-accent">
						{counts.total} total
					</span>
					<span className="rounded-full px-2 py-1 bg-surface-2">
						prebid: {counts.prebid}
					</span>
					<span className="rounded-full px-2 py-1 bg-surface-2">
						gpt: {counts.gpt}
					</span>
				</div>
			</header>

			{failed && (
				<p role="alert" className="text-sm text-danger">
					{RUN_FAILED_TEXT}
				</p>
			)}

			{/* The advertiser shell has no ad slots: these are what "Request & display" fills */}
			<DemoSlots />

			<div className="rounded-card border border-border bg-surface p-4">
				<div className="flex flex-wrap items-center gap-3">
					<button
						type="button"
						className="btn-primary disabled:opacity-60"
						onClick={request}
						disabled={busy !== null}
					>
						{busy === "req" ? "Requesting…" : "Request & display"}
					</button>
					<button
						type="button"
						className="btn-ghost disabled:opacity-60"
						onClick={refresh}
						disabled={busy !== null}
					>
						{busy === "refresh" ? "Refreshing…" : "Refresh bids"}
					</button>

					<div className="mx-2 hidden sm:block h-6 w-px bg-border" />

					<button
						type="button"
						aria-pressed={live}
						onClick={() => setLive((v) => !v)}
						className={[
							"h-10 px-4 rounded-card border",
							live
								? "bg-accent-solid text-on-accent border-accent-solid"
								: "border-border bg-surface hover:bg-surface-2",
						].join(" ")}
						title="Pause/Resume live events"
					>
						{live ? "Live: on" : "Live: paused"}
					</button>

					<button type="button" onClick={clearAll} className="btn-ghost">
						Clear
					</button>
					<button
						type="button"
						onClick={copyAll}
						className="btn-ghost"
						title="Copy filtered JSON"
					>
						{copied ? "Copied" : "Copy JSON"}
					</button>
					<button type="button" onClick={exportJson} className="btn-ghost">
						Export
					</button>

					<div className="ml-auto flex flex-wrap items-center gap-3">
						<div className="flex items-center gap-2">
							<label className="inline-flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									checked={srcOn.prebid}
									onChange={(e) =>
										setSrcOn((s) => ({ ...s, prebid: e.target.checked }))
									}
									className="rounded border-border text-accent focus:ring-accent bg-surface"
								/>
								<span>Prebid</span>
							</label>
							<label className="inline-flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									checked={srcOn.gpt}
									onChange={(e) =>
										setSrcOn((s) => ({ ...s, gpt: e.target.checked }))
									}
									className="rounded border-border text-accent focus:ring-accent bg-surface"
								/>
								<span>GPT</span>
							</label>
						</div>

						<input
							placeholder="Filter by type…"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							className="h-10 w-56 rounded-card border border-border bg-surface px-3 text-sm focus:outline-none focus:ring-2 focus:ring-accent"
						/>

						<label className="flex items-center gap-2 text-sm">
							<span>Limit</span>
							<select
								value={limit}
								onChange={(e) => setLimit(Number(e.target.value))}
								className="h-10 rounded-card border border-border bg-surface px-2 focus:outline-none focus:ring-2 focus:ring-accent"
							>
								{[100, 250, 500, 1000].map((n) => (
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
				{filtered.length === 0 && (
					<li className="p-4 text-sm text-muted">
						No events yet. In GAM-only mode, check{" "}
						<code className="px-1 rounded bg-surface-2">
							gpt:slotRenderEnded
						</code>
						.
					</li>
				)}

				{filtered.map((e, i) => {
					const key = `${e.ts}-${e.type}-${payloadId(e.payload)}-${i}`;
					const isOpen = !!expanded[key];
					const src = e.src ?? inferSrc(e.type);
					return (
						<li key={key} className="p-3">
							<div className="flex items-center justify-between gap-3">
								<div className="flex items-center gap-2">
									<span className="font-mono text-xs text-muted">
										{fmtTime(e.ts)}
									</span>
									<span
										className={[
											"inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
											src === "gpt"
												? "bg-surface-2 text-fg"
												: "bg-accent-soft text-accent-ink",
										].join(" ")}
									>
										{src}
									</span>
									<span className="text-sm font-semibold">{e.type}</span>
								</div>

								<div className="flex items-center gap-2">
									<button
										type="button"
										className="h-8 px-3 rounded-lg border border-border bg-surface hover:bg-surface-2 text-xs"
										onClick={async () => {
											await navigator.clipboard.writeText(
												JSON.stringify(e.payload, null, 2),
											);
										}}
										title="Copy payload"
									>
										Copy
									</button>
									<button
										type="button"
										className="h-8 px-3 rounded-lg border border-border bg-surface hover:bg-surface-2 text-xs"
										onClick={() =>
											setExpanded((s) => ({ ...s, [key]: !s[key] }))
										}
										aria-expanded={isOpen}
										aria-controls={`payload-${i}`}
									>
										{isOpen ? "Hide" : "Show"}
									</button>
								</div>
							</div>

							<pre
								id={`payload-${i}`}
								className={[
									"mt-2 max-h-64 overflow-auto rounded-lg border text-xs",
									"border-border bg-surface",
									isOpen ? "p-3" : "p-0 h-0 overflow-hidden border-0",
								].join(" ")}
							>
								{isOpen ? JSON.stringify(e.payload, null, 2) : null}
							</pre>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
