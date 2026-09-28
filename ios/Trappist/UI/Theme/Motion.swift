import SwiftUI

/// Motion language "settling paper" — docs/MOTION.md. The only home for
/// animation curves; views reference these, never inline numbers.
enum Motion {
    private static func seconds(_ ms: CGFloat) -> Double { Double(ms) / 1000 }

    static let quick = Animation.easeOut(duration: seconds(Tokens.Duration.quick))
    static let standard = Animation.timingCurve(0.33, 1, 0.68, 1, duration: seconds(Tokens.Duration.standard)) // out-cubic
    static let gentle = Animation.timingCurve(0.22, 1, 0.36, 1, duration: seconds(Tokens.Duration.gentle)) // out-quint
    static let exit = Animation.easeIn(duration: seconds(Tokens.Duration.exit))
    static let ambient = Animation.easeInOut(duration: seconds(Tokens.Duration.ambient))

    /// The only overshoot in the app — avatars, markers, badges.
    static let avatar = Animation.interpolatingSpring(
        stiffness: Double(Tokens.Spring.avatarStiffness), damping: Double(Tokens.Spring.avatarDamping))
    /// Bottom-sheet release. No overshoot.
    static let sheet = Animation.interpolatingSpring(
        stiffness: Double(Tokens.Spring.sheetStiffness), damping: Double(Tokens.Spring.sheetDamping))

    static func stagger(_ index: Int, max: Int = 8) -> Double {
        seconds(Tokens.Duration.staggerStep) * Double(min(index, max))
    }
}
