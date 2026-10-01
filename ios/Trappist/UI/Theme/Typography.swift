import SwiftUI

/// Type scale — docs/DESIGN.md §3. Sizes come from Tokens; font names are the
/// PostScript names of the files in Resources/Fonts (registered via UIAppFonts).
enum FontName {
    static let serifMedium = "Newsreader-Medium"
    static let serifMediumItalic = "Newsreader-MediumItalic"
    static let serifSemiBold = "Newsreader-SemiBold"
    static let sansRegular = "Manrope-Regular"
    static let sansMedium = "Manrope-Medium"
    static let sansSemiBold = "Manrope-SemiBold"

    static let all = [serifMedium, serifMediumItalic, serifSemiBold, sansRegular, sansMedium, sansSemiBold]
}

enum TextStyle {
    case display, title, heading, body, bodyStrong, label, caption, overline, stats

    var font: Font {
        switch self {
        case .display: .custom(FontName.serifSemiBold, size: Tokens.FontSize.display, relativeTo: .largeTitle)
        case .title: .custom(FontName.serifMedium, size: Tokens.FontSize.title, relativeTo: .title)
        case .heading: .custom(FontName.serifMedium, size: Tokens.FontSize.heading, relativeTo: .title3)
        case .body: .custom(FontName.sansRegular, size: Tokens.FontSize.body, relativeTo: .body)
        case .bodyStrong: .custom(FontName.sansSemiBold, size: Tokens.FontSize.body, relativeTo: .body)
        case .label: .custom(FontName.sansMedium, size: Tokens.FontSize.label, relativeTo: .subheadline)
        case .caption: .custom(FontName.sansRegular, size: Tokens.FontSize.caption, relativeTo: .caption)
        case .overline: .custom(FontName.sansSemiBold, size: Tokens.FontSize.overline, relativeTo: .caption2)
        case .stats: .custom(FontName.sansRegular, size: Tokens.FontSize.body, relativeTo: .body).monospacedDigit()
        }
    }

    /// Extra space between lines so the rendered line height matches the token.
    var lineSpacing: CGFloat {
        switch self {
        case .display: Tokens.LineHeight.display - Tokens.FontSize.display
        case .title: Tokens.LineHeight.title - Tokens.FontSize.title
        case .heading: Tokens.LineHeight.heading - Tokens.FontSize.heading
        case .body, .bodyStrong, .stats: Tokens.LineHeight.body - Tokens.FontSize.body
        case .label: Tokens.LineHeight.label - Tokens.FontSize.label
        case .caption: Tokens.LineHeight.caption - Tokens.FontSize.caption
        case .overline: Tokens.LineHeight.overline - Tokens.FontSize.overline
        }
    }
}

extension View {
    /// Dynamic Type scales these fonts via `relativeTo:` (SPEC §7: dynamic font sizes).
    func textStyle(_ style: TextStyle) -> some View {
        font(style.font)
            .lineSpacing(style.lineSpacing)
            .tracking(style == .display ? Tokens.LetterSpacing.display : style == .overline ? Tokens.LetterSpacing.overline : 0)
            .textCase(style == .overline ? .uppercase : nil)
    }
}
