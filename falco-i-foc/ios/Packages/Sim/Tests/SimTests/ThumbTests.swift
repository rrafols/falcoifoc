// How the aircraft follows a thumb: it should stop turning soon after the stick is let go.
import Core
import Foundation
import simd
import Testing
@testable import Sim

/// Holds the stick for a second and lets go. Degrees turned while held, and after that.
@MainActor private func turn(_ plane: PlaneID, roll: Float, pitch: Float, lead: Float?) -> (held: Float, after: Float) {
    let game = Game(GameChoice(battle: "barcelona", plane: plane), ground: Flat(), career: Career(defaults: UserDefaults(suiteName: "thumb-\(UUID())")!), seed: 5)
    var last = game.advance(1 / 60, input: PlayerInput())
    func step(_ i: PlayerInput) -> Float {
        func nose(_ f: Frame) -> Vec3 { f.planes.first(where: \.isPlayer)?.orientation.act(Vec3(1, 0, 0)) ?? Vec3(1, 0, 0) }
        let was = nose(last)
        last = game.advance(1 / 60, input: i)
        return acos(min(1, simd_dot(was, nose(last)))) * 180 / .pi
    }
    var held: Float = 0, after: Float = 0
    for _ in 0..<30 { _ = step(PlayerInput()) }
    for _ in 0..<60 { var i = PlayerInput(); i.roll = roll; i.pitch = pitch; if let lead { i.lead = lead }; held += step(i) }
    for _ in 0..<90 { var i = PlayerInput(); if lead != nil { i.lead = 0 }; after += step(i) }
    return (held, after)
}
@MainActor @Test(arguments: [PlaneID.i16, .spitfire, .me262]) func letsGo(_ plane: PlaneID) {
    for (roll, pitch) in [(Float(1), Float(0)), (0, 0.8), (0.4, 0)] {
        let mouse = turn(plane, roll: roll, pitch: pitch, lead: nil), thumb = turn(plane, roll: roll, pitch: pitch, lead: max(abs(roll), abs(pitch)))
        print("THUMB \(plane) \(roll) \(pitch): mouse \(Int(mouse.held))° + \(Int(mouse.after))°, thumb \(Int(thumb.held))° + \(Int(thumb.after))°")
        #expect(thumb.after <= mouse.after + 1 && thumb.after < max(15, thumb.held * 0.5))
        if roll == 1 { #expect(thumb.after < mouse.after * 0.5) }
        #expect(thumb.held > mouse.held * 0.8)
    }
}
