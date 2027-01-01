import { ADS_DEBUG } from "virtual:ads-config";
import {
	lazy,
	type ReactElement,
	Suspense,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import {
	createBrowserRouter,
	Navigate,
	Outlet,
	type RouteObject,
	RouterProvider,
	ScrollRestoration,
	useLocation,
	useRouteError,
} from "react-router-dom";
import AdvertiserLayout from "@/components/AdvertiserLayout";
import AuthLayout from "@/components/AuthLayout";
import DemoNotice from "@/components/DemoNotice";
import { ErrorScreen } from "@/components/ErrorScreen";
import Loader from "@/components/Loader";
import ReaderLayout from "@/components/ReaderLayout";
import WakeUpNotice from "@/components/WakeUpNotice";
import { isSignInRunning } from "@/lib/auth";
import { cn } from "@/lib/cn";
import { justLeftFor, leavePage } from "@/lib/leavePage";
import { hasPendingRedirect, nextTargetFrom } from "@/lib/redirect";
import { markHistoryEntry, SCROLL_POSITIONS_KEY } from "@/lib/scrollPositions";
import { focusPageTitle, usePageFocus } from "@/lib/usePageFocus";
import { reportError } from "@/reporting/errors";
import { useAuth } from "@/store/auth";
import NotFound from "./NotFound";
import { SessionUnavailable } from "./SessionUnavailable";

const Feed = lazy(() => import("@/features/news/Feed"));
const ArticlePage = lazy(() => import("@/features/news/ArticlePage"));
const LoginForm = lazy(() => import("@/features/auth/LoginForm"));
const RegisterForm = lazy(() => import("@/features/auth/RegisterForm"));
// Development builds only: the constant is false in production, so the chunk is not even built
const AdsDebugPage = ADS_DEBUG
	? lazy(() => import("@/features/ads/AdsDebugPage"))
	: () => null;
const CreateAdShadow = lazy(() => import("@/features/ads/CreateAdShadow"));
const AdDemo = lazy(() => import("@/features/ads/AdDemo"));
const AdvertisePage = lazy(() => import("@/features/advertise/AdvertisePage"));
// Lazy like the rest: the charts and table library stay out of the first download
const MyAdsPage = lazy(() => import("@/features/myAds/MyAdsPage"));
const StatsPage = lazy(() => import("@/features/stats/StatsPage"));
const AboutPage = lazy(() => import("@/features/info/AboutPage"));
const PrivacyPage = lazy(() => import("@/features/info/PrivacyPage"));

const SESSION_CHECK_LABEL = "Checking your session...";

function SessionCheck() {
	return (
		<div className="flex flex-col items-center py-12">
			<Loader label={SESSION_CHECK_LABEL} />
			<WakeUpNotice pending />
		</div>
	);
}

/**
 * A repeated check opened the page at the same address, so `usePageFocus` sees no page change and
 * the focused element is gone: focus goes to the page's title. Runs once the page is on screen.
 */
function useFocusAfterUnavailable(
	unavailable: boolean,
	isLoggedIn: boolean,
): void {
	const wasUnavailable = useRef(false);
	useEffect(() => {
		// Never cleared: StrictMode runs the effect twice, and the second run must see it too
		if (unavailable) wasUnavailable.current = true;
		const opened = wasUnavailable.current && isLoggedIn;
		// Focus the reader has moved somewhere else meanwhile stays there
		if (opened && document.activeElement === document.body) {
			return focusPageTitle();
		}
	}, [unavailable, isLoggedIn]);
}

/**
 * The page is opened from one where the check had failed before: that answer is old, so ask again,
 * once per opening. On mount only: a check that fails while the page is open is not repeated.
 * Not while a sign-in runs: that one checks the session itself when it succeeds.
 * Before paint, so the old error and the header's sign-in never show.
 */
function useRecheckOnOpen(): void {
	useLayoutEffect(() => {
		const { sessionUnknown, isLoading, recheck } = useAuth.getState();
		if (sessionUnknown && !isLoading && !isSignInRunning()) recheck();
	}, []);
}

function RequireAuth({ children }: { children: ReactElement }) {
	const { isLoggedIn, isLoading, sessionUnknown } = useAuth();
	const location = useLocation();
	useRecheckOnOpen();
	useFocusAfterUnavailable(sessionUnknown, isLoggedIn);
	// Not the sign-in form: the reader may well be signed in. Before `isLoading`: the screen, with
	// its focused button, stays while it asks again
	if (sessionUnknown) return <SessionUnavailable />;
	if (isLoading) return <SessionCheck />;
	return isLoggedIn ? (
		children
	) : (
		<Navigate to="/login" replace state={{ from: location }} />
	);
}

/**
 * Full page load to a backend page. Whether we just came back from it is decided once, when this
 * mounts: the trip itself writes the marker, so asking again on a later re-render (store or
 * location update before the unload) would wrongly read it as a bounce.
 */
function LeaveForServerPage({ path }: { path: string }) {
	const [bounced] = useState(() => justLeftFor(path));
	useEffect(() => {
		if (!bounced) leavePage(path);
	}, [bounced, path]);
	// Came straight back: the backend did not accept the session, so stop instead of looping
	if (bounced) return <Navigate to="/" replace />;
	return <Loader />;
}

/**
 * Login and sign-up pages. The only place that sends a signed-in user on: right after signing in
 * (the forms only refresh the session) and when a signed-in user opens /login. The target is the
 * page saved by RequireAuth or the backend's `?next=`, checked by `nextTargetFrom`.
 */
function PublicOnly({ children }: { children: ReactElement }) {
	const { isLoggedIn, isLoading } = useAuth();
	const location = useLocation();
	if (isLoading) return <SessionCheck />;
	if (!isLoggedIn) return children;

	const target = nextTargetFrom(location.state, location.search);
	if (target.fullReload) {
		// A new path remounts it, so the bounce check runs for that path too
		return <LeaveForServerPage key={target.path} path={target.path} />;
	}
	return <Navigate to={target.path} replace />;
}

/**
 * Starts the session check but never blocks the page: while the backend wakes up, the header,
 * feed and ad slots are already visible; only routes that need the answer wait for it.
 */
function AuthBootstrap() {
	const hydrate = useAuth((s) => s.hydrate);
	useEffect(() => {
		void hydrate();
	}, [hydrate]);
	usePageFocus();
	return (
		<>
			{/* A new page opens at its top; Back returns to the place it was left at */}
			<ScrollRestoration storageKey={SCROLL_POSITIONS_KEY} />
			<Outlet />
			<DemoNotice />
		</>
	);
}

/**
 * Fixed text only: the thrown message can be a chunk URL or a server's text, so it goes to error
 * reporting, never to the page.
 */
export function RouteError() {
	const err = useRouteError();
	useEffect(() => {
		reportError(err, { where: "route" });
	}, [err]);
	return <ErrorScreen />;
}

/** Reader pages with the auction's ad slots. */
const adPages: RouteObject[] = [
	{ index: true, element: <Feed /> },
	{
		// Guests read stories too; sign-in is only for the advertiser tools
		path: "news/:id",
		element: <ArticlePage />,
	},
	// Public: the page sells the slots, so a guest must see it without signing in
	{ path: "advertise", element: <AdvertisePage /> },
	{ path: "about", element: <AboutPage /> },
];

/**
 * Each form's own height from `lg` (rem, so it follows the text size): sign-in 484 px, sign-in
 * with the continue notice 564 px, sign-up 536 px.
 */
const LOGIN_FORM_HEIGHT = "lg:min-h-[30.25rem]";
const LOGIN_NOTICE_FORM_HEIGHT = "lg:min-h-[35.25rem]";
const REGISTER_FORM_HEIGHT = "lg:min-h-[33.5rem]";

/**
 * From `lg` the auth columns are centred, so a card that grew when its form arrived would move
 * the page. The box keeps the form's height while the session check or the form chunk loads;
 * the e2e `auth-layout.spec.ts` fails if a form outgrows its height.
 */
function ReservedFormBox({
	height,
	children,
}: {
	height: string;
	children: ReactElement;
}) {
	return (
		<div className={cn("flex flex-col justify-center", height)}>
			<Suspense fallback={<Loader />}>
				<PublicOnly>{children}</PublicOnly>
			</Suspense>
		</div>
	);
}

/** Sent here from a page that needs sign-in, the form has one more line: the continue notice. */
function LoginRoute() {
	const { state, search } = useLocation();
	const height = hasPendingRedirect(state, search)
		? LOGIN_NOTICE_FORM_HEIGHT
		: LOGIN_FORM_HEIGHT;
	return (
		<ReservedFormBox height={height}>
			<LoginForm />
		</ReservedFormBox>
	);
}

/** Sign in and sign up: their own shell, with house slots away from the form. */
const authPages: RouteObject[] = [
	{
		path: "login",
		element: <LoginRoute />,
	},
	{
		path: "register",
		element: (
			<ReservedFormBox height={REGISTER_FORM_HEIGHT}>
				<RegisterForm />
			</ReservedFormBox>
		),
	},
];

/** Reader pages with house slots only: no auction runs and the Prebid file is not downloaded. */
const houseAdPages: RouteObject[] = [
	// The privacy page must not start the auction it describes
	{ path: "privacy", element: <PrivacyPage /> },
	// Inside the frame: the header stays, so the visitor still has every way out
	{ path: "*", element: <NotFound /> },
];

/** Signed-in tools with a form or private numbers: house slots only. */
const advertiserToolPages: RouteObject[] = [
	{ path: "stats", element: <StatsPage /> },
	{ path: "ads/create", element: <CreateAdShadow /> },
	{ path: "ads/mine", element: <MyAdsPage /> },
];

/** Runs its own auction slots. Public: the feed runs the same auction for guests. */
const adDemoPages: RouteObject[] = [{ path: "ads/demo", element: <AdDemo /> }];

/** Each signed-in group checks the session inside its shell, so the header stays while it waits. */
function signedInOnly(children: RouteObject[]): RouteObject {
	return {
		element: (
			<RequireAuth>
				<Outlet />
			</RequireAuth>
		),
		children,
	};
}

export const routes = [
	{
		// One root for the whole app: the session check runs once, whichever shell is open
		element: <AuthBootstrap />,
		errorElement: <RouteError />,
		children: [
			{ element: <ReaderLayout />, children: adPages },
			{ element: <AuthLayout />, children: authPages },
			{ element: <ReaderLayout ads="house" />, children: houseAdPages },
			{
				element: <AdvertiserLayout houseAds />,
				children: [signedInOnly(advertiserToolPages)],
			},
			{ element: <AdvertiserLayout openToGuests />, children: adDemoPages },
			...(ADS_DEBUG
				? [
						{
							element: <AdvertiserLayout />,
							children: [
								signedInOnly([
									{ path: "ads/debug", element: <AdsDebugPage /> },
								]),
							],
						},
						{
							path: "ads-debug",
							element: <Navigate to="/ads/debug" replace />,
						},
					]
				: []),
		],
	},
] satisfies RouteObject[];

markHistoryEntry();
const router = createBrowserRouter(routes);

export default function AppRoutes() {
	return (
		<Suspense fallback={<Loader />}>
			<RouterProvider router={router} />
		</Suspense>
	);
}
