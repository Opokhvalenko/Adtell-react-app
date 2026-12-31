import {
	type QueryKey,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";
import { useRef, useState } from "react";
import { userQueryKey, writeQueryData } from "@/lib/query";
import {
	HTTP_NOT_FOUND,
	isSessionExpired,
	retryUnlessClientError,
} from "@/lib/requestError";
import { safeLocalStorage } from "@/lib/safe-storage";
import { useAuth } from "@/store/auth";
import {
	BAD_SHAPE,
	createSavedView,
	deleteSavedView,
	fetchSavedViews,
	type SavedView,
	type SavedViewInput,
	SavedViewsRequestError,
	savedViewsErrorMessage,
	updateSavedView,
} from "./savedViewsApi";
import { SAVED_VIEWS_ERROR_TEXT } from "./savedViewsText";
import { effectiveViewName, viewNameKey } from "./utils/viewName";

const SAVED_VIEWS_SCOPE = "savedViews";
/** Where views lived before they moved to the account (Q1: not imported, removed). */
const OLD_LOCAL_KEY = "stats_views";

/** Key of the list for one account; exported for tests. */
export function savedViewsKey(userId: string): QueryKey {
	return userQueryKey(userId, SAVED_VIEWS_SCOPE);
}

/** A write that failed. `signIn`: the session is gone, so the page offers «Sign in». */
type Failed = { kind: "failed"; message: string; signIn?: true };

/** What a press of Save or Delete view led to. `ignored`: another write was running. */
export type SaveOutcome =
	| { kind: "ignored" }
	| { kind: "saved"; updated: boolean; id: string | null }
	| Failed;
export type DeleteOutcome = { kind: "ignored" } | { kind: "deleted" } | Failed;

function failed(message: string, error: unknown): Failed {
	return isSessionExpired(error)
		? { kind: "failed", message, signIn: true }
		: { kind: "failed", message };
}

type SaveVars = { input: SavedViewInput; targetId: string | null };

function isBadShape(error: unknown): boolean {
	return error instanceof SavedViewsRequestError && error.status === BAD_SHAPE;
}

/** A wrong-shape answer will be the same next time; only 5xx / network errors are retried. */
function shouldRetry(failures: number, error: unknown): boolean {
	return !isBadShape(error) && retryUnlessClientError(failures, error);
}

function findByKey(
	views: readonly SavedView[] | undefined,
	name: string,
): SavedView | undefined {
	// The name Save would send: an empty field is «Default», spaces around it do not count
	const key = viewNameKey(effectiveViewName(name));
	return views?.find((v) => viewNameKey(v.name) === key);
}

/**
 * The signed-in account's saved views plus Save and Delete. Every write waits for the server and
 * then reloads the list (on the demo account a save may drop another visitor's view). One write
 * at a time: a press while one runs sends nothing and resolves `ignored`.
 */
export function useSavedViews() {
	const userId = useAuth((s) => s.userId);
	const queryClient = useQueryClient();
	// Without an account the query stays pending: Statistics sits behind RequireAuth
	const key = savedViewsKey(userId ?? "");

	const query = useQuery<SavedView[]>({
		queryKey: key,
		queryFn: async () => {
			const views = await fetchSavedViews();
			// Old browser-only views are not imported (Q1); dropped once the account's list is read
			safeLocalStorage.removeItem(OLD_LOCAL_KEY);
			return views;
		},
		enabled: userId !== null,
		retry: shouldRetry,
		// Another tab or demo visitor may change the list
		staleTime: 0,
		refetchOnWindowFocus: true,
	});

	// A failed reload does not throw: the cached list is returned (an override then says «Could
	// not save», which stays true)
	const reload = async (): Promise<SavedView[] | undefined> => {
		await queryClient.invalidateQueries({ queryKey: key });
		return queryClient.getQueryData<SavedView[]>(key);
	};

	const save = useMutation({
		mutationFn: ({ input, targetId }: SaveVars) =>
			targetId === null
				? createSavedView(input)
				: updateSavedView(targetId, input),
	});
	const remove = useMutation({
		mutationFn: (id: string) => deleteSavedView(id),
	});

	// Pending state reaches the buttons only on the next render; the ref guards the same tick
	const writingRef = useRef(false);
	const [writing, setWriting] = useState(false);

	async function oneWrite<T>(run: () => Promise<T>): Promise<T | null> {
		if (writingRef.current) return null;
		writingRef.current = true;
		setWriting(true);
		try {
			return await run();
		} finally {
			writingRef.current = false;
			setWriting(false);
		}
	}

	const findByName = (name: string) => findByKey(query.data, name);

	/** POST when no listed view has this name key, PUT over the one that has. */
	async function saveView(input: SavedViewInput): Promise<SaveOutcome> {
		const outcome = await oneWrite(async (): Promise<SaveOutcome> => {
			const targetId = findByName(input.name)?.id ?? null;
			const updated = targetId !== null;
			try {
				const view = await save.mutateAsync({ input, targetId });
				if (view === null) {
					// Saved, but the answer was unreadable: the reloaded list says which one it is
					const fresh = await reload();
					return {
						kind: "saved",
						updated,
						id: targetId ?? findByKey(fresh, input.name)?.id ?? null,
					};
				}
				await writeQueryData<SavedView[]>(
					queryClient,
					key,
					(views) =>
						views.some((v) => v.id === view.id)
							? views.map((v) => (v.id === view.id ? view : v))
							: [...views, view],
					true,
				);
				return { kind: "saved", updated, id: view.id };
			} catch (error) {
				return failed(await saveFailure(error, input), error);
			}
		});
		return outcome ?? { kind: "ignored" };
	}

	async function saveFailure(
		error: unknown,
		input: SavedViewInput,
	): Promise<string> {
		const message = savedViewsErrorMessage(error, "save");
		if (!(error instanceof SavedViewsRequestError)) return message;
		const { conflict, status } = error;
		if (conflict === null && status !== HTTP_NOT_FOUND) return message;
		// The list on screen was out of date: show the server's one
		const fresh = await reload();
		// «Already exists» only when the reloaded list proves it; otherwise (keys differ between
		// the page and the server) a second press would hit the same 409 again
		if (conflict === "nameTaken" && !findByKey(fresh, input.name)) {
			return SAVED_VIEWS_ERROR_TEXT.saveFailed;
		}
		return message;
	}

	async function deleteView(id: string): Promise<DeleteOutcome> {
		const outcome = await oneWrite(async (): Promise<DeleteOutcome> => {
			try {
				await remove.mutateAsync(id);
			} catch (error) {
				return failed(savedViewsErrorMessage(error, "delete"), error);
			}
			await writeQueryData<SavedView[]>(
				queryClient,
				key,
				(views) => views.filter((v) => v.id !== id),
				true,
			);
			return { kind: "deleted" };
		});
		return outcome ?? { kind: "ignored" };
	}

	return {
		query,
		views: query.data,
		findByName,
		saveView,
		deleteView,
		writing,
		/** True from the press on, before `writing` reaches a render. */
		isWriting: () => writingRef.current,
	};
}
