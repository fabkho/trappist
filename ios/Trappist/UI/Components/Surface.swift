import SwiftUI

/// Floating chrome (map filter chips, sheet handles). Liquid Glass on iOS 26+,
/// a material fallback below. This is the pattern for every iOS 26 API:
/// design for 26, keep a plain fallback for 17–25.
struct ChromeSurface: ViewModifier {
    var cornerRadius: CGFloat = Tokens.Radius.pill

    func body(content: Content) -> some View {
        if #available(iOS 26, *) {
            content.glassEffect(.regular, in: .rect(cornerRadius: cornerRadius))
        } else {
            content.background(.ultraThinMaterial, in: .rect(cornerRadius: cornerRadius))
        }
    }
}

extension View {
    func chromeSurface(cornerRadius: CGFloat = Tokens.Radius.pill) -> some View {
        modifier(ChromeSurface(cornerRadius: cornerRadius))
    }
}
