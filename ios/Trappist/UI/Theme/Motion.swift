import SwiftUI

/// Motion language "settling paper" — docs/MOTION.md. The only home for
/// animation curves; views reference these, never inline numbers.
enum Motion {
    static let quick = Animation.easeOut(duration: Tokens.Duration.quick)
    static let standard = Animation.timingCurve(0.33, 1, 0.68, 1, duration: Tokens.Duration.standard) // out-cubic
    static let gentle = Animation.timingCurve(0.22, 1, 0.36, 1, duration: Tokens.Duration.gentle) // out-quint
    static let exit = Animation.easeIn(duration: Tokens.Duration.exit)
    static let ambient = Animation.easeInOut(duration: Tokens.Duration.ambient)

    /// The only overshoot in the app — avatars, markers, badges.
    static let avatar = Animation.interpolatingSpring(
        stiffness: Double(Tokens.Spring.avatarStiffness), damping: Double(Tokens.Spring.avatarDamping))
    /// Bottom-sheet release. No overshoot.
    static let sheet = Animation.interpolatingSpring(
        stiffness: Double(Tokens.Spring.sheetStiffness), damping: Double(Tokens.Spring.sheetDamping))

    static func stagger(_ index: Int, max: Int = 8) -> Double {
        Tokens.Duration.staggerStep * Double(min(index, max))
    }
}
