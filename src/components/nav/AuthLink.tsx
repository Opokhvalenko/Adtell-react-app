import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { type AuthPath, authLinkTo, isOnPath } from "@/lib/redirect";

/**
 * «Sign in» / «Sign up» in the header. Shown on the auth pages too, so the visitor can switch
 * forms; there it keeps `?next=` and the saved page, and marks the page that is open.
 * With `returnHere` it saves the open page, as RequireAuth does when it sends to sign-in.
 */
export function AuthLink({
	to,
	returnHere,
	onSelect,
	className,
	children,
}: {
	to: AuthPath;
	returnHere: boolean;
	onSelect?: () => void;
	className: string;
	children: ReactNode;
}) {
	const location = useLocation();
	const isCurrent = isOnPath(location.pathname, to);
	const from = returnHere
		? { pathname: "/login", search: "", state: { from: location } }
		: location;
	return (
		<Link
			{...authLinkTo(to, from)}
			onClick={onSelect}
			aria-current={isCurrent ? "page" : undefined}
			className={className}
		>
			{children}
		</Link>
	);
}
