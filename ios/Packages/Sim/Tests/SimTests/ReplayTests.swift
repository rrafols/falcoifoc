import Core
import Foundation
import simd
import Testing
@testable import Sim

@MainActor @Test func replay() throws {
    // The bot of the other tests isn't needed: a battle that goes on until someone falls to the player.
    let r = Recorder()
    func frame(_ t: Double, kills: Int) -> Frame {
        var f = Frame()
        f.time = t; f.dt = 1 / 60; f.hud.kills = kills
        var me = PlaneInstance(id: 1, plane: .i16, side: .rep, paint: .blue, position: Vec3(Float(t) * 100, 0, 500), orientation: Quat(ix: 0, iy: 0, iz: 0, r: 1), velocity: [100, 0, 0]); me.isPlayer = true
        var foe = me; foe.id = 2; foe.side = .nat; foe.isPlayer = false; foe.position.x += 200; foe.damage = kills > 0 ? 1 : 0.3
        f.planes = [me, foe]
        f.puffs = [Puff(position: .zero, size: 1, life: 1, color: .one)]
        return f
    }
    for i in 0..<1200 { r.note(frame(Double(i) / 60, kills: i >= 600 ? 1 : 0)) }
    let clip = try #require(r.clip)
    #expect(clip.victim == 2 && abs(clip.kill - 10) < 0.02)
    #expect(abs(clip.frames.first!.time - 5) < 0.05 && abs(clip.frames.last!.time - 13.5) < 0.05)

    let s = try #require(Studio(clip, ground: Flat()))
    var puffs = 0, was = -1.0, x: Float = -1
    for _ in 0..<3000 {
        let f = s.advance(1 / 60)
        if f.time < was { break } // round again
        #expect(f.planes[1].position.x >= x) // smooth, never back
        #expect(simd_dot(f.camera.forward, simd_normalize(f.planes[1].position - f.camera.position)) > 0.999)
        x = f.planes[1].position.x; was = f.time; puffs += f.puffs.count
    }
    #expect(puffs >= clip.frames.count - 2 && puffs <= clip.frames.count)

    let p = try #require(Studio(photo: frame(3, kills: 0), ground: Flat())), a = p.advance(0.02).camera
    p.turn(100, 0); let b = p.advance(0.02)
    #expect(b.dt == 0 && b.time == 3 && simd_distance(a.position, b.camera.position) > 3)
    p.turn(0, -9999); #expect(p.advance(0).camera.position.z >= 3)
}
