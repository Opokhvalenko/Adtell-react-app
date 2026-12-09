import { Suspense } from "react";
import { Outlet } from "react-router-dom";
import Loader from "./Loader";

/** A lazy page loads inside the shell, so the header (and ad slots) never disappear. */
export default function PageOutlet() {
	return (
		<Suspense fallback={<Loader />}>
			<Outlet />
		</Suspense>
	);
}
