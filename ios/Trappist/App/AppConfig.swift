import Foundation

/// Values injected at build time through Config/Secrets.xcconfig → Info.plist.
struct AppConfig: Sendable, Equatable {
    let supabaseURL: URL
    let supabaseAnonKey: String

    enum Problem: Error, Equatable {
        case missing(String)
        case invalidURL(String)
    }

    /// Reads from an Info.plist-shaped dictionary so tests can pass their own.
    static func load(from info: [String: Any]) -> Result<AppConfig, Problem> {
        guard let rawURL = nonEmpty(info["SupabaseURL"]) else { return .failure(.missing("SupabaseURL")) }
        guard let key = nonEmpty(info["SupabaseAnonKey"]) else { return .failure(.missing("SupabaseAnonKey")) }
        guard let url = URL(string: rawURL), url.scheme != nil, url.host() != nil else {
            return .failure(.invalidURL(rawURL))
        }
        return .success(AppConfig(supabaseURL: url, supabaseAnonKey: key))
    }

    static let current: Result<AppConfig, Problem> = load(from: Bundle.main.infoDictionary ?? [:])

    /// An unexpanded build setting like "$(SUPABASE_URL)" counts as missing.
    private static func nonEmpty(_ value: Any?) -> String? {
        guard let string = (value as? String)?.trimmingCharacters(in: .whitespaces),
              !string.isEmpty, !string.hasPrefix("$(") else { return nil }
        return string
    }
}
