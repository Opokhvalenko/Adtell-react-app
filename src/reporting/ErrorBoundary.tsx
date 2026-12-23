import React from "react";
import { ErrorScreen } from "@/components/ErrorScreen";
import { reportError } from "@/reporting/errors";

type ErrorBoundaryProps = {
	children: React.ReactNode;
};

type ErrorBoundaryState = {
	hasError: boolean;
};

export class ErrorBoundary extends React.Component<
	ErrorBoundaryProps,
	ErrorBoundaryState
> {
	constructor(props: ErrorBoundaryProps) {
		super(props);
		this.state = { hasError: false };
	}
	static getDerivedStateFromError() {
		return { hasError: true };
	}
	componentDidCatch(error: unknown, errorInfo: unknown) {
		reportError(error, { errorInfo });
	}
	render() {
		// Reported in componentDidCatch; the screen itself reports nothing
		if (this.state.hasError) return <ErrorScreen />;
		return this.props.children;
	}
}
