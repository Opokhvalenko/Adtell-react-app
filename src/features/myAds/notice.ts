import { isSessionExpired } from "@/lib/requestError";
import { myAdsErrorMessage } from "./api";

/** A message about the last action: shown in the live region or inside the delete dialog. */
export type Notice = {
	kind: "info" | "error";
	text: string;
	/** The session is gone: offer «Sign in» instead of «Try again». */
	signIn: boolean;
};

export function infoNotice(text: string): Notice {
	return { kind: "info", text, signIn: false };
}

export function errorNotice(
	error: unknown,
	action: "load" | "update" | "delete",
): Notice {
	return {
		kind: "error",
		text: myAdsErrorMessage(error, action),
		signIn: isSessionExpired(error),
	};
}
