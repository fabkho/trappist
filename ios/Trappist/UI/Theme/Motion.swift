import SwiftUI

/// Libellus' motion language — docs/MOTION.md. The only home for animation
/// curves; views reference these, never inline numbers. Durations and curves
/// come from the generated tokens (`Tokens.Duration`, `Tokens.Easing`).
enum Motion {
    private static func curve(_ c: Tokens.TimingCurve, _ duration: TimeInterval) -> Animation {
        .timingCurve(c.x1, c.y1, c.x2, c.y2, duration: duration)
    }

    static let instant = curve(Tokens.Easing.standard, Tokens.Duration.instant)
    static let quick = curve(Tokens.Easing.standard, Tokens.Duration.quick)
    static let standard = curve(Tokens.Easing.standard, Tokens.Duration.standard)
    static let exit = curve(Tokens.Easing.exit, Tokens.Duration.exit)
    static let sheet = curve(Tokens.Easing.sheet, Tokens.Duration.sheet)
    static let sheetExit = curve(Tokens.Easing.exit, Tokens.Duration.sheetExit)
    /// The map's camera.
    static let gentle = curve(Tokens.Easing.gentle, Tokens.Duration.gentle)

    // Exceptions (docs/MOTION.md): the only motions that may overshoot or loop.

    /// A marker's drop and an avatar's pop.
    static let avatar = Animation.interpolatingSpring(
        stiffness: Double(Tokens.Expressive.avatarStiffness), damping: Double(Tokens.Expressive.avatarDamping))
    /// Her own face breathing on the map while she is alone there.
    static let breathe = curve(Tokens.Easing.wave, Tokens.Expressive.breathe)

    static func stagger(_ index: Int, max: Int = 15) -> Double {
        Tokens.Expressive.dropStep * Double(min(index, max))
    }
}
