// The same figures as the web game: web.json comes from running combat/src itself.
import Core
import Foundation
import simd
import XCTest
@testable import Sim

final class WebTests: XCTestCase {
    struct Flown: Decodable { var top: Float, turn: Float, z: Float, trace: [Float], boost: Float?, hp: Float? }
    struct Web: Decodable {
        var arcade: [String: Flown], real: [String: Flown], specs: [String: [Float]], waves: [String], daily: [String: String], clouds: [Float], offers: [String: String]
    }
    static let web = try! JSONDecoder().decode(Web.self, from: Data(contentsOf: URL(fileURLWithPath: #filePath).deletingLastPathComponent().appending(path: "web.json")))
    let web = WebTests.web, dt: Float = 1 / 60

    private func world(_ id: PlaneID, _ real: Bool, _ battle: String = "montserrat") -> World {
        var s = Settings(plane: id, paint: .blue, skill: 0.5)
        s.realistic = real; s.planes = 12; s.blue = 6
        return World(GameData.battles.all.first { $0.id == battle }!, s, Flat(), Dice(1))
    }
    private func plane(_ id: PlaneID, _ real: Bool) -> Plane {
        let spec = world(id, real).playerSpec, p = Plane(id: 1, spec: spec, side: .rep, name: "x", paint: .blue, dice: Dice(1))
        p.real = real
        p.place([0, 0, 1000], along: [1, 0, 0], speed: spec.vmax * 0.85)
        p.controls.throttle = real ? 1 : 0.85
        return p
    }
    private func circle(_ p: Plane, _ go: (Vec3) -> Void) -> Float {
        var sum: Float = 0, last = atan2(p.fwd.y, p.fwd.x), n = 0
        while sum < 2 * .pi && n < 5400 {
            go(Vec3(cos(last + 1), sin(last + 1), 0))
            p.step(dt)
            let now = atan2(p.fwd.y, p.fwd.x), d = now - last
            sum += d - 2 * .pi * (d / (2 * .pi)).rounded()
            last = now
            n += 1
        }
        return Float(n) * dt
    }
    private func close(_ a: Float, _ b: Float, _ share: Float, _ what: String, least: Float = 0.02) { XCTAssertEqual(a, b, accuracy: max(least, abs(b) * share), what) }
    private func trace(_ p: Plane, _ web: Flown, _ what: String) {
        let mine = [p.pos.x, p.pos.y, p.pos.z, p.fwd.x, p.fwd.y, p.fwd.z, p.speed]
        for (a, b) in zip(mine, web.trace) { XCTAssertEqual(a, b, accuracy: 0.15 + abs(b) * 0.002, "\(what): \(mine) \(web.trace)") }
    }

    func testArcadeFlight() {
        for id in GameData.arcade.planes {
            let w = web.arcade[id.rawValue]!, p = plane(id, false)
            p.aim = [1, 0, 0]
            for _ in 0..<1200 { p.step(dt) }
            close(p.speed, w.top, 0.002, "\(id) top")
            p.boosting = true
            for _ in 0..<600 { p.step(dt) }
            close(p.speed, w.boost!, 0.002, "\(id) boost")
            p.boosting = false
            for _ in 0..<600 { p.step(dt) }
            let turn = circle(p) { p.aim = $0 }
            close(turn, w.turn, 0.005, "\(id) turn", least: 0.034)
            close(p.spec.hp, w.hp!, 0.001, "\(id) hp")
            print("arcade \(id): \(Int(w.top * 3.6)) km/h, full turn \(turn) s (web \(w.turn))")
            let q = plane(id, false)
            q.controls.pitch = 1
            for _ in 0..<90 { q.step(dt) }
            q.controls.pitch = 0.2; q.controls.roll = 1
            for _ in 0..<40 { q.step(dt) }
            trace(q, w, "\(id)")
        }
    }
    func testRealisticFlight() {
        for id in GameData.arcade.planes {
            let w = web.real[id.rawValue]!, p = plane(id, true)
            for _ in 0..<3600 { steer(p, [1, 0, 0], 1, 3); p.step(dt) }
            close(p.speed, w.top, 0.003, "\(id) top")
            let turn = circle(p) { steer(p, $0, 1, 3) }
            close(turn, w.turn, 0.01, "\(id) turn")
            print("realistic \(id): \(Int(p.speed * 3.6)) km/h after a full turn of \(turn) s (web \(w.turn))")
            let q = plane(id, true)
            q.controls.pitch = 0.6
            for _ in 0..<120 { q.step(dt) }
            q.controls.roll = 0.5
            for _ in 0..<60 { q.step(dt) }
            trace(q, w, "realistic \(id)")
        }
    }
    func testSpecs() {
        for (key, v) in web.specs {
            let k = key.split(separator: " ").map(String.init), cast: World.Cast = ["grunt": .grunt, "ace": .ace, "bomber": .bomber, "wingman": .wingman, "striker": .striker, "boss": .boss][k[0]]!
            let w = world(.spitfire, false, k[2] == "quick" ? "quick-montserrat" : k[2] == "endless" ? "montserrat-endless" : "montserrat")
            w.wave = Int(k[3])!
            let s = w.send(cast, RED, PlaneID(rawValue: k[1])!, 1, [0, 0, 1500], [1000, 0, 0])[0].spec
            for (a, b) in zip([s.vmax, s.gMax, s.rollRate, s.hp, s.guns.first?.damage ?? 0], v) { close(a, b, 0.001, key, least: 0.001) }
        }
    }
    private func flat(_ w: Wave) -> String {
        [w.fighters.map { "\($0.plane) \($0.count)\($0.aces ? " aces" : "")" }.joined(separator: ", "), w.bombers.map { "\($0.plane) \($0.count)" } ?? "", w.boss?.rawValue ?? "", "\(w.ground ?? 0)"].joined(separator: " | ")
    }
    func testWaves() { for (i, w) in web.waves.enumerated() { XCTAssertEqual(flat(endlessWave(i + 1)), w, "wave \(i + 1)") } }
    func testDaily() {
        for (day, text) in web.daily {
            let d = Career.challenge(day), place = GameData.battles.arenas.first { $0.zone == d.battle.zone && $0.centre == d.battle.centre }!.id
            XCTAssertEqual(([place, d.choice.plane.rawValue, d.choice.weather.rawValue] + d.battle.arcade.waves!.map(flat)).joined(separator: " / "), text)
            var dice = TextDice("\(day) upgrades"), l = Loadout { dice.next() }
            let offers = (0..<3).map { _ in
                let o = l.offer(3) { _ in true }
                l.add(o[0].id)
                return o.map(\.id).joined(separator: " ")
            }.joined(separator: " / ")
            XCTAssertEqual(offers, web.offers[day])
        }
    }
    func testClouds() {
        var c = CloudMap(base: 1000, cover: 0.66)
        c.drift = [300, -200]
        for (i, v) in web.clouds.enumerated() {
            let i = Double(i), p = Vec3(Float(sin(i) * 6000), Float(cos(i * 1.7) * 6000), Float(1300 + 200 * sin(i * 0.3)))
            XCTAssertEqual(c.thickness(at: p), v, accuracy: 0.002, "\(p)")
        }
    }
}
