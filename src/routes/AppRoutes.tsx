import { ADS_DEBUG } from "virtual:ads-config";
import { lazy, type ReactElement, Suspense, useEffect, useState } from "react";
import {
	createBrowserRouter,
	Navigate,
	type RouteObject,
	RouterProvider,
	useLocation,
	useRouteError,
} from "react-router-dom";
import Layout from "@/components/Layout";
import Loader from "@/components/Loader";
import WakeUpNotice from "@/components/WakeUpNotice";
import { justLeftFor, leavePage } from "@/lib/leavePage";
import { nextTargetFrom } from "@/lib/redirect";
import { useAuth } from "@/store/auth";
import NotFound from "./NotFound";

const Feed = lazy(() => import("@/features/news/Feed"));
const ArticlePage = lazy(() => import("@/features/news/ArticlePage"));
const NewsModal = lazy(() => import("@/features/news/NewsModal"));
const LoginForm = lazy(() => import("@/features/auth/LoginForm"));
const RegisterForm = lazy(() => import("@/features/auth/RegisterForm"));
// Development builds only: the constant is false in production, so the chunk is not even built
const AdsDebugPage = ADS_DEBUG
	? lazy(() => import("@/features/ads/AdsDebugPage"))
	: () => null;
const CreateAdShadow = lazy(() => import("@/features/ads/CreateAdShadow"));
const AdDemo = lazy(() => import("@/features/ads/AdDemo"));
// Lazy like the rest: the charts and table library stay out of the first download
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
	return <Navigate to={target.path} state={target.state} replace />;
}

/**
 * Starts the session check but never blocks the page: while the backend wakes up, the header,
 * feed and ad slots are already visible; only routes that need the answer wait for it.
 */
function AuthBootstrap({ children }: { children: React.ReactNode }) {
	const hydrate = useAuth((s) => s.hydrate);
	useEffect(() => {
		void hydrate();
	}, [hydrate]);
	return <>{children}</>;
}

function RouteError() {
	const err = useRouteError();
	const message =
		err &&
		typeof err === "object" &&
		"message" in err &&
		typeof (err as { message: unknown }).message === "string"
			? (err as { message: string }).message
			: "Something went wrong.";
	return (
		<div className="max-w-xl mx-auto p-6">
			<h1 className="text-xl font-semibold mb-2">Error</h1>
			<p className="text-sm opacity-80">{message}</p>
		</div>
	);
}

export const routes = [
	{
		element: (
			<AuthBootstrap>
				<Layout />
			</AuthBootstrap>
		),
		errorElement: <RouteError />,
		children: [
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
				path: "news/:id",
				element: (
					<RequireAuth>
						<ArticlePage />
					</RequireAuth>
				),
			},
			{
				path: "ads/create",
				element: (
					<RequireAuth>
						<CreateAdShadow />
					</RequireAuth>
				),
			},
			{
				path: "ads/demo",
				element: (
					<RequireAuth>
						<AdDemo />
					</RequireAuth>
				),
			},
			{
				path: "stats",
				element: (
					<RequireAuth>
						<StatsPage />
					</RequireAuth>
				),
			},

			...(ADS_DEBUG
				? [
						{
							path: "ads/debug",
							element: (
								<RequireAuth>
									<AdsDebugPage />
								</RequireAuth>
							),
						},
						{
							path: "ads-debug",
							element: <Navigate to="/ads/debug" replace />,
						},
					]
				: []),

			// Inside the frame: the header stays, so the visitor still has every way out
			{ path: "*", element: <NotFound /> },
		],
	},
	{
		path: "news/:id/modal",
		element: (
			<RequireAuth>
				<NewsModal />
			</RequireAuth>
		),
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
