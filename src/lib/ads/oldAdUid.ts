import { safeLocalStorage } from "@/lib/safe-storage";

/**
 * Older builds kept a random ad id under this key. Nothing ever sent it anywhere, so the app
 * no longer makes one and deletes the copy a returning browser still has (see the Privacy page).
 */
export const OLD_AD_UID_KEY = "ad_uid";

export function forgetOldAdUid(): void {
	safeLocalStorage.removeItem(OLD_AD_UID_KEY);
}
