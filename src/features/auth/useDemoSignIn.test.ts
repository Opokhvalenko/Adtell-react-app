import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AUTH_ERROR_TEXT, AuthRequestError, apiDemoLogin } from "@/lib/auth";
import { useAuth } from "@/store/auth";
import { useDemoSignIn } from "./useDemoSignIn";

vi.mock("@/lib/auth", async () => ({
	...(await vi.importActual<object>("@/lib/auth")),
	apiDemoLogin: vi.fn(),
}));

const hydrate = vi.fn<() => Promise<boolean>>();

beforeEach(() => {
	vi.mocked(apiDemoLogin).mockReset().mockResolvedValue(undefined);
	hydrate.mockReset().mockResolvedValue(true);
	useAuth.setState({ hydrate, demoNotice: false });
});

describe("useDemoSignIn", () => {
	it("signs in, then refreshes the session", async () => {
		const { result } = renderHook(() => useDemoSignIn());

		await act(() => result.current.start());

		expect(apiDemoLogin).toHaveBeenCalledTimes(1);
		expect(hydrate).toHaveBeenCalledTimes(1);
		expect(useAuth.getState().demoNotice).toBe(true);
		expect(result.current.error).toBeNull();
		expect(result.current.pending).toBe(false);
	});

	it("an unconfirmed session is an error, not silence", async () => {
		hydrate.mockResolvedValue(false);
		const { result } = renderHook(() => useDemoSignIn());

		await act(() => result.current.start());

		expect(result.current.error).toBe(AUTH_ERROR_TEXT.sessionUnconfirmed);
		expect(useAuth.getState().demoNotice).toBe(false);
	});

	it.each([
		[404, AUTH_ERROR_TEXT.demoUnavailable],
		[429, AUTH_ERROR_TEXT.busy],
		[500, AUTH_ERROR_TEXT.failed],
	])("a %i gives its message and no session refresh", async (status, text) => {
		vi.mocked(apiDemoLogin).mockRejectedValue(new AuthRequestError(status));
		const { result } = renderHook(() => useDemoSignIn());

		await act(() => result.current.start());

		expect(result.current.error).toBe(text);
		expect(hydrate).not.toHaveBeenCalled();
		expect(useAuth.getState().demoNotice).toBe(false);
	});

	it("a network failure gives the general message", async () => {
		vi.mocked(apiDemoLogin).mockRejectedValue(new TypeError("Failed to fetch"));
		const { result } = renderHook(() => useDemoSignIn());

		await act(() => result.current.start());

		expect(result.current.error).toBe(AUTH_ERROR_TEXT.failed);
	});

	it("two quick starts send one request", async () => {
		let finish: () => void = () => {};
		vi.mocked(apiDemoLogin).mockReturnValue(
			new Promise((resolve) => {
				finish = resolve;
			}),
		);
		const { result } = renderHook(() => useDemoSignIn());

		// Both in the same tick, before the pending flag re-renders
		act(() => {
			void result.current.start();
			void result.current.start();
		});
		expect(result.current.pending).toBe(true);
		await act(async () => finish());

		await waitFor(() => expect(result.current.pending).toBe(false));
		expect(apiDemoLogin).toHaveBeenCalledTimes(1);
	});

	it("a new start clears the last error; clearError clears it too", async () => {
		vi.mocked(apiDemoLogin).mockRejectedValueOnce(new AuthRequestError(429));
		const { result } = renderHook(() => useDemoSignIn());
		await act(() => result.current.start());
		expect(result.current.error).toBe(AUTH_ERROR_TEXT.busy);

		await act(() => result.current.start());
		expect(result.current.error).toBeNull();

		vi.mocked(apiDemoLogin).mockRejectedValueOnce(new AuthRequestError(429));
		await act(() => result.current.start());
		act(() => result.current.clearError());
		expect(result.current.error).toBeNull();
	});
});
