/**
 * Look of a button whose request is on its way. It gets `aria-disabled`, not `disabled`: a
 * disabled button drops keyboard focus to the page (or out of a dialog). Its handler ignores
 * presses meanwhile, and the hook ignores a second request anyway.
 */
export const WAITING_CLASSES =
	"aria-disabled:cursor-not-allowed aria-disabled:opacity-50";
