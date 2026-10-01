import Testing
import UIKit
@testable import Trappist

struct AppConfigTests {
    @Test func readsBothValues() throws {
        let result = AppConfig.load(from: [
            "SupabaseURL": "http://127.0.0.1:54321",
            "SupabaseAnonKey": "anon",
        ])
        let config = try result.get()
        #expect(config.supabaseURL.host() == "127.0.0.1")
        #expect(config.supabaseAnonKey == "anon")
    }

    @Test func unexpandedBuildSettingCountsAsMissing() {
        let result = AppConfig.load(from: [
            "SupabaseURL": "$(SUPABASE_URL)",
            "SupabaseAnonKey": "anon",
        ])
        #expect(result == .failure(.missing("SupabaseURL")))
    }

    /// The classic xcconfig mistake: "http://host" without the $() trick ends up as "http:".
    @Test func truncatedURLIsRejected() {
        let result = AppConfig.load(from: [
            "SupabaseURL": "http:",
            "SupabaseAnonKey": "anon",
        ])
        #expect(result == .failure(.invalidURL("http:")))
    }
}

struct FontTests {
    /// Catches a font missing from Resources/Fonts or UIAppFonts, or a wrong PostScript name.
    @Test(arguments: FontName.all)
    func brandFontIsRegistered(_ name: String) {
        #expect(UIFont(name: name, size: 12) != nil)
    }
}
