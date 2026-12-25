// Steering by tilting the device: like a wheel for turning, towards you to climb.
import Core
import simd
#if os(iOS)
import CoreMotion
import UIKit
#endif

@MainActor final class TiltReader {
    /// How the device was held at the start.
    private var level: Float?
    private var running = false
    #if os(iOS)
    private let motion = CMMotionManager()
    #endif

    func reset() {
        level = nil
        #if os(iOS)
        if running { motion.stopDeviceMotionUpdates(); running = false }
        #endif
    }
    /// Right and up, -1..1.
    func read() -> Vec2? {
        #if os(iOS)
        guard motion.isDeviceMotionAvailable else { return nil }
        if !running { running = true; motion.deviceMotionUpdateInterval = 1 / 60; motion.startDeviceMotionUpdates() }
        guard let g = motion.deviceMotion?.gravity else { return nil }
        let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first
        return lean(Vec3(Float(g.x), Float(g.y), Float(g.z)), homeOnRight: scene?.interfaceOrientation != .landscapeLeft)
        #else
        return nil
        #endif
    }
    /// `g`: gravity in the device's own axes (x to the right and y up when held upright, z out of the screen).
    func lean(_ g: Vec3, homeOnRight: Bool) -> Vec2 {
        // The same in the axes of the picture.
        let right = homeOnRight ? -g.y : g.y, up = homeOnRight ? g.x : -g.x
        let wheel = atan2(right, hypot(up, g.z)), pitch = atan2(-g.z, -up)
        if level == nil { level = pitch }
        var v = Vec2(wheel / 0.45, (level! - pitch) / 0.35)
        let far = simd_length(v)
        if far > 1 { v /= far }
        return v
    }
}
