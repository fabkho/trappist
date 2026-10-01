import Supabase

/// The one Supabase client. Repositories take it as a dependency; views never touch it.
/// Sessions persist in the Keychain (supabase-swift's default on iOS).
enum Backend {
    static let client: SupabaseClient? = {
        guard case let .success(config) = AppConfig.current else { return nil }
        return SupabaseClient(supabaseURL: config.supabaseURL, supabaseKey: config.supabaseAnonKey)
    }()
}
