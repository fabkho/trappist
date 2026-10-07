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
        case .display: .custom(FontName.serifSemiBold, size: Tokens.Text.display.size, relativeTo: .largeTitle)
        case .title: .custom(FontName.serifMedium, size: Tokens.Text.title.size, relativeTo: .title)
        case .heading: .custom(FontName.serifMedium, size: Tokens.Text.heading.size, relativeTo: .title3)
        case .body: .custom(FontName.sansRegular, size: Tokens.Text.body.size, relativeTo: .body)
        case .bodyStrong: .custom(FontName.sansSemiBold, size: Tokens.Text.body.size, relativeTo: .body)
        case .label: .custom(FontName.sansMedium, size: Tokens.Text.label.size, relativeTo: .subheadline)
        case .caption: .custom(FontName.sansRegular, size: Tokens.Text.caption.size, relativeTo: .caption)
        case .overline: .custom(FontName.sansSemiBold, size: Tokens.Text.overline.size, relativeTo: .caption2)
        case .stats: .custom(FontName.sansRegular, size: Tokens.Text.body.size, relativeTo: .body).monospacedDigit()
        }
    }

    /// Extra space between lines so the rendered line height matches the token.
    var lineSpacing: CGFloat {
        switch self {
        case .display: Tokens.Text.display.lineHeight - Tokens.Text.display.size
        case .title: Tokens.Text.title.lineHeight - Tokens.Text.title.size
        case .heading: Tokens.Text.heading.lineHeight - Tokens.Text.heading.size
        case .body, .bodyStrong, .stats: Tokens.Text.body.lineHeight - Tokens.Text.body.size
        case .label: Tokens.Text.label.lineHeight - Tokens.Text.label.size
        case .caption: Tokens.Text.caption.lineHeight - Tokens.Text.caption.size
        case .overline: Tokens.Text.overline.lineHeight - Tokens.Text.overline.size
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
