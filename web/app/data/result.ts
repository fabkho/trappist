/**
 * What a data-layer call that brings something back resolves to: the thing, or
 * a German sentence saying why not. Never both, never a thrown error for
 * something a member can cause.
 */
export type Loaded<T> = { data: T; error: null } | { data: null; error: string }

export const loaded = <T>(data: T): Loaded<T> => ({ data, error: null })
export const failed = <T = never>(error: string): Loaded<T> => ({ data: null, error })

/**
 * What a data-layer call that only does something resolves to: nothing, or a
 * German sentence saying why not.
 */
export type Done = { error: string | null }

export const done = (): Done => ({ error: null })
export const refusedWith = (error: string): Done => ({ error })
