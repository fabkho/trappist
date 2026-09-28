import SwiftUI

/// Placeholder until the auth screens land. Shows whether the build
/// has its Supabase config, so a missing Secrets.xcconfig is obvious.
struct RootView: View {
    var body: some View {
        VStack(spacing: Tokens.Space.md) {
            Text("Trappist")
                .textStyle(.display)
                .foregroundStyle(Tokens.Color.ink)
            Text(status)
                .textStyle(.caption)
                .foregroundStyle(Tokens.Color.inkMuted)
                .padding(.horizontal, Tokens.Space.md)
                .padding(.vertical, Tokens.Space.sm)
                .chromeSurface()
                .accessibilityIdentifier("root.configStatus")
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity)
        .background(Tokens.Color.surface)
    }

    private var status: String {
        switch AppConfig.current {
        case let .success(config): "Backend: \(config.supabaseURL.host() ?? "?")"
        case let .failure(.missing(key)): "Fehlt: \(key) (Config/Secrets.xcconfig)"
        case let .failure(.invalidURL(url)): "Ungültige URL: \(url)"
        }
    }
}

#Preview {
    RootView()
}
