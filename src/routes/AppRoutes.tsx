import { ADS_DEBUG } from "virtual:ads-config";
import { lazy, type ReactElement, Suspense, useEffect, useState } from "react";
import {
	createBrowserRouter,
	Navigate,
	Outlet,
	type RouteObject,
	RouterProvider,
	useLocation,
	useRouteError,
} from "react-router-dom";
import AdvertiserLayout from "@/components/AdvertiserLayout";
import Loader from "@/components/Loader";
import ReaderLayout from "@/components/ReaderLayout";
import { Button } from "@/components/ui/Button";
import WakeUpNotice from "@/components/WakeUpNotice";
import { justLeftFor, leavePage } from "@/lib/leavePage";
import { nextTargetFrom } from "@/lib/redirect";
import { reportError } from "@/reporting/errors";
import { useAuth } from "@/store/auth";
import NotFound from "./NotFound";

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

const SESSION_CHECK_LABEL = "Checking your session...";

function SessionCheck() {
	return (
		<div className="flex flex-col items-center py-12">
			<Loader label={SESSION_CHECK_LABEL} />
			<WakeUpNotice pending />
		</div>
	);
}

function RequireAuth({ children }: { children: ReactElement }) {
	const { isLoggedIn, isLoading } = useAuth();
	const location = useLocation();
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
	return <Outlet />;
}

export const ROUTE_ERROR_TEXT = {
	title: "Something went wrong",
	body: "This page could not be shown. Reloading usually helps, for example after the site was updated.",
	reload: "Reload page",
} as const;

/**
 * Fixed text only: the thrown message can be a chunk URL or a server's text, so it goes to error
 * reporting, never to the page.
 */
export function RouteError() {
	const err = useRouteError();
	useEffect(() => {
		reportError(err, { where: "route" });
	}, [err]);
	return (
		<div className="mx-auto max-w-xl p-6">
			<h1 className="mb-2 text-xl font-semibold text-fg">
				{ROUTE_ERROR_TEXT.title}
			</h1>
			<p className="mb-5 text-sm text-muted">{ROUTE_ERROR_TEXT.body}</p>
			<Button type="button" onClick={() => window.location.reload()}>
				{ROUTE_ERROR_TEXT.reload}
			</Button>
		</div>
	);
}

/** Reader pages with ad slots (sign-in pages use the slot-free form shell inside the same layout). */
const adPages: RouteObject[] = [
	{ index: true, element: <Feed /> },
	{
		path: "login",
		element: (
			<PublicOnly>
				<LoginForm />
			</PublicOnly>
		),
	},
	{
		path: "register",
		element: (
			<PublicOnly>
				<RegisterForm />
			</PublicOnly>
		),
	},
	{
		// Guests read stories too; sign-in is only for the advertiser tools
		path: "news/:id",
		element: <ArticlePage />,
	},
];

/** Reader pages without ad slots: no auction runs and the Prebid file is not downloaded. */
const noAdPages: RouteObject[] = [
	// Public: the page sells the slots, so a guest must see it without signing in
	{ path: "advertise", element: <AdvertisePage /> },
	// Inside the frame: the header stays, so the visitor still has every way out
	{ path: "*", element: <NotFound /> },
];

/** Signed-in tools; one RequireAuth for all of them, inside the shell, so the header stays. */
const advertiserPages: RouteObject[] = [
	{ path: "stats", element: <StatsPage /> },
	{ path: "ads/create", element: <CreateAdShadow /> },
	{ path: "ads/mine", element: <MyAdsPage /> },
	{ path: "ads/demo", element: <AdDemo /> },
	...(ADS_DEBUG ? [{ path: "ads/debug", element: <AdsDebugPage /> }] : []),
];

export const routes = [
	{
		// One root for the whole app: the session check runs once, whichever shell is open
		element: <AuthBootstrap />,
		errorElement: <RouteError />,
		children: [
			{ element: <ReaderLayout />, children: adPages },
			{ element: <ReaderLayout ads={false} />, children: noAdPages },
			{
				element: <AdvertiserLayout />,
				children: [
					{
						element: (
							<RequireAuth>
								<Outlet />
							</RequireAuth>
						),
						children: advertiserPages,
					},
				],
			},
			...(ADS_DEBUG
				? [{ path: "ads-debug", element: <Navigate to="/ads/debug" replace /> }]
				: []),
		],
	},
] satisfies RouteObject[];

const router = createBrowserRouter(routes, {
	future: { v7_startTransition: true, v7_relativeSplatPath: true },
});

export default function AppRoutes() {
	return (
		<Suspense fallback={<Loader />}>
			<RouterProvider router={router} />
		</Suspense>
	);
}
