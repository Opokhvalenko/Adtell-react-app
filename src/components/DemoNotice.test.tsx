import { act, fireEvent, render, screen } from "@testing-library/react";
import { createMemoryRouter, Outlet, RouterProvider } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import { useAuth } from "@/store/auth";
import DemoNotice, { DEMO_NOTICE_TEXT } from "./DemoNotice";
import { MAIN_CONTENT_ID } from "./SkipLink";

const region = () => screen.getByTestId("demo-notice");

function renderAt(path: string) {
	const router = createMemoryRouter(
		[
			{
				element: (
					<>
						<Outlet />
						<DemoNotice />
					</>
				),
				children: [
					{ path: "*", element: <main id={MAIN_CONTENT_ID} tabIndex={-1} /> },
				],
			},
		],
		{ initialEntries: [path] },
	);
	render(<RouterProvider router={router} />);
	return router;
}

beforeEach(() => {
	useAuth.setState({ isLoggedIn: true, isLoading: false, demoNotice: false });
});

describe("DemoNotice", () => {
	it("the live region is there before its text, so the text is read out", () => {
		renderAt("/");
		const before = region();
		expect(before).toBeEmptyDOMElement();
		expect(screen.queryByRole("button")).toBeNull();

		act(() => useAuth.getState().showDemoNotice());
		expect(region()).toBe(before);
		// Only the message: the button beside it is not part of what is read out
		expect(before.textContent).toBe("You are signed in with the demo account.");
	});

	it.each(["/login", "/register"])(
		"a sign-in from %s: the message stays on the page that opens, and goes with the next one",
		async (path) => {
			const router = renderAt(path);
			act(() => useAuth.getState().showDemoNotice());
			await act(() => router.navigate("/stats"));
			expect(region()).toHaveTextContent(DEMO_NOTICE_TEXT.signedIn);

			await act(() => router.navigate("/"));
			expect(region()).toBeEmptyDOMElement();
			await act(() => router.navigate("/stats"));
			expect(region()).toBeEmptyDOMElement();
		},
	);

	it("a change of the query keeps it", async () => {
		const router = renderAt("/stats");
		act(() => useAuth.getState().showDemoNotice());
		await act(() => router.navigate("/stats?group=day"));
		expect(region()).toHaveTextContent(DEMO_NOTICE_TEXT.signedIn);
	});

	it("«Close message» hides it and hands focus to the page", () => {
		renderAt("/");
		act(() => useAuth.getState().showDemoNotice());
		fireEvent.click(
			screen.getByRole("button", { name: DEMO_NOTICE_TEXT.close }),
		);
		expect(region()).toBeEmptyDOMElement();
		expect(screen.getByRole("main")).toHaveFocus();
	});

	it("signed out, it is gone, also for the next ordinary sign-in", () => {
		renderAt("/");
		act(() => useAuth.getState().showDemoNotice());
		act(() => useAuth.getState().completeLogout());
		expect(region()).toBeEmptyDOMElement();
		act(() => useAuth.setState({ isLoggedIn: true }));
		expect(region()).toBeEmptyDOMElement();
	});
});
