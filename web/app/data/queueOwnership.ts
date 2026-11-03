import { claimQueue as claim, type ClaimOptions } from '#layers/chat/app/utils/queue'

// Moved into the chat layer (`@fabkho/chat` `app/utils/queue.ts`). This path stays for the chat store and keeps the
// tab id where it has always been in `sessionStorage` (`trappist.tabId`), so a reload finds its queue as before.
export * from '#layers/chat/app/utils/queue'

export const TAB_ID_STORAGE_KEY = 'trappist.tabId'

export const claimQueue = (options: ClaimOptions) => claim({ tabIdKey: TAB_ID_STORAGE_KEY, ...options })
