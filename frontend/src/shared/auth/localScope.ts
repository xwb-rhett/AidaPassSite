// Keep the pre-login keys exclusively for visitors. Account keys never share
// the visitor draft/bookmark prefixes, including during a storage event.
export function localScope(userId: string | null) {
  return userId === null
    ? "aidapass:"
    : "aidapass:member:" + encodeURIComponent(userId) + ":";
}
