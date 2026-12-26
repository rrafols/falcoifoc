// Whole battles without a picture, with a computer flying the player.
import Core
import Foundation
import simd
import XCTest
@testable import Sim

@MainActor final class BattleTests: XCTestCase {
    /// SIM_BATTLES: only those whose name contains it.
    private let only = ProcessInfo.processInfo.environment["SIM_BATTLES"] ?? "", seed = UInt64(ProcessInfo.processInfo.environment["SIM_SEED"] ?? "") ?? 7

    private func career() -> Career {
        let name = "sim-tests-\(UUID().uuidString)"
        addTeardownBlock { UserDefaults().removePersistentDomain(forName: name) }
        return Career(defaults: UserDefaults(suiteName: name)!, open: true)
    }

    struct Report { var result: GameResult?, seconds: Double = 0, slowest: Double = 0, mean: Double = 0, most = 0, puffs = 0, worst = "", game: Game! }

    /// Plays until the end, or for so many seconds of the battle.
    @discardableResult
    private func play(_ c: GameChoice, limit: Double = 7200, wave: Int = 1, bot: Bot = Bot(), look: ((Game, Frame) -> Void)? = nil) -> Report {
        let ground = Hills((GameData.battles.all.first { $0.id == c.battle } ?? GameData.battles.arenas[0]).arcade)
        let g = Game(c, ground: ground, career: career(), seed: seed, wave: wave)
        var bot = bot, r = Report(), frames = 0, spent = 0.0, name = "\(c.battle)\(c.realistic ? " realistic" : "")"
        name += c.freeForAll ? " all" : ""
        while g.result == nil && r.seconds < limit {
            if let o = g.offer { g.choose(o[frames % o.count]) }
            let i = bot.input(g), start = DispatchTime.now().uptimeNanoseconds
            let f = g.advance(1 / 60, input: i)
            let took = Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6
            spent += took; frames += 1; r.seconds += Double(f.dt)
            if took > r.slowest { r.slowest = took }
            r.most = max(r.most, f.planes.count); r.puffs = max(r.puffs, f.puffs.count)
            if let bad = check(f, ground, g) { XCTFail("\(name) at \(f.time) s: \(bad)"); break }
            look?(g, f)
        }
        if g.result == nil {
            for p in g.world.planes where p.side == RED && p.alive { print("  left: \(p.spec.id) at \(p.pos), \(p.speed) m/s, hp \(p.hp), ammo \(p.ammo), after \(p.pilot.target?.name ?? "-"), going back \(p.goingBack), chasers \(p.chasers)") }
            print("  me at \(g.world.player.pos), \(g.world.player.speed) m/s, ammo \(g.world.player.ammo); pause \(g.world.pause), fighting \(g.world.fighting)")
        }
        r.result = g.result; r.mean = spent / Double(max(1, frames)); r.game = g
        let w = g.world
        print(String(format: "%@ (%@): %@ after %.0f s, wave %d, %d points, %d kills, %d ground, lives %d, losses blue %d red %d; %.3f ms per frame, slowest %.2f; up to %d aircraft, %d puffs", name, c.plane.rawValue, g.result.map { ($0.won ? "won" : "lost") + " (" + $0.ending + ")" } ?? "still going", r.seconds, w.wave, w.score, w.playerKills, w.playerGround, w.lives, w.losses.blue, w.losses.red, r.mean, r.slowest, r.most, r.puffs))
        return r
    }
    private func check(_ f: Frame, _ ground: Ground, _ g: Game) -> String? {
        func bad(_ v: Vec3) -> Bool { !v.finite || length(v) > 60_000 }
        func bad(_ q: Quat) -> Bool { !(abs(q.length - 1) < 0.01) }
        if bad(f.camera.position) || bad(f.camera.orientation) || !f.camera.fov.isFinite { return "camera \(f.camera)" }
        if let z = ground.height(f.camera.position.x, f.camera.position.y), f.camera.position.z < z - 3 { return "camera under the ground" }
        for p in f.planes {
            if bad(p.position) || bad(p.orientation) || bad(p.velocity) || !p.damage.isFinite || !(p.pitch + p.roll + p.yaw).isFinite { return "aircraft \(p)" }
            if p.id > 0, let z = ground.height(p.position.x, p.position.y), p.position.z < z - 14 { return "\(p.plane) \(p.id) is \(z - p.position.z) m under the ground, damage \(p.damage)" }
        }
        for b in f.bodies where bad(b.position) || bad(b.orientation) { return "body \(b)" }
        for t in f.tracers where bad(t.position) || bad(t.velocity) || !t.alpha.isFinite { return "tracer \(t)" }
        for q in f.ground where bad(q.position) || !q.heading.isFinite || !(0...1).contains(q.damage) { return "ground \(q)" }
        for p in f.puffs where bad(p.position) || bad(p.velocity) || !(p.size + p.life + p.alpha).isFinite { return "puff \(p)" }
        for s in f.sounds where bad(s.position) { return "sound \(s)" }
        let h = f.hud
        for v in [h.speed, h.altitude, h.clearance, h.heading, h.load, h.health, h.boost, h.heat, h.strain, h.ice] where !v.isFinite { return "instruments \(h)" }
        if !(0..<360.001).contains(h.heading) || !(0...1).contains(h.health) { return "instruments: heading \(h.heading), health \(h.health)" }
        for m in h.markers where bad(m.position) || !m.health.isFinite { return "marker \(m)" }
        if Set(h.markers.map(\.id)).count != h.markers.count || Set(f.planes.map(\.id)).count != f.planes.count || Set(f.ground.map(\.id)).count != f.ground.count { return "two things with the same number" }
        return nil
    }
    private func choice(_ b: Battle, _ realistic: Bool = false, _ plane: PlaneID? = nil) -> GameChoice {
        var c = GameChoice(battle: b.id, plane: plane ?? b.arcade.planes?.first ?? .spitfire)
        c.realistic = realistic
        return c
    }
    /// The endless mode only ends when the player does; a good one lasts too long for a test, so then from a later wave.
    private func endless(realistic: Bool) {
        for b in GameData.battles.arenas where b.arcade.mode == .endless && (only.isEmpty || b.id.contains(only)) {
            let r = play(choice(b, realistic), limit: 900)
            XCTAssert(r.result != nil || r.game.world.wave > 6, "\(b.id) is stuck in wave \(r.game.world.wave)")
            if r.result == nil { 
                // Good gunners hold a battery for hours: there, one who doesn't shoot.
                var bot = Bot(); bot.idle = b.arcade.post != nil
                XCTAssertNotNil(play(choice(b, realistic), limit: 1800, wave: 30, bot: bot).result, "\(b.id) doesn't end")
            }
        }
    }
    private func all(_ list: [Battle], realistic: Bool) {
        for b in list where only.isEmpty || b.id.contains(only) {
            let r = play(choice(b, realistic))
            XCTAssertNotNil(r.result, "\(b.id) doesn't end")
        }
    }

    func testArenas() { all(GameData.battles.arenas.filter { $0.arcade.mode == .mission }, realistic: false) }
    func testArenasRealistic() { all(GameData.battles.arenas.filter { $0.arcade.mode == .mission }, realistic: true) }
    func testEndless() { endless(realistic: false) }
    func testEndlessRealistic() { endless(realistic: true) }
    func testHistoric() { all(GameData.battles.historic, realistic: false) }
    func testHistoricRealistic() { all(GameData.battles.historic, realistic: true) }
    func testCampaign() { all(GameData.battles.campaign, realistic: false) }
    func testCampaignRealistic() { all(GameData.battles.campaign, realistic: true) }
    func testQuick() { all(GameData.battles.quick, realistic: false) }
    func testQuickRealistic() { all(GameData.battles.quick, realistic: true) }
    func testGunner() {
        let b = GameData.battles.historic.first { $0.id == "hist-senia" }!
        for real in [false, true] { XCTAssertNotNil(play(choice(b, real, .sb2)).result) }
    }
    /// Time goes by from one hour to the next, and what can be seen with it.
    func testTimeGoesBy() {
        var c = GameChoice(battle: "montserrat", plane: .spitfire)
        c.time = .dusk; c.passing = true
        let g = Game(c, ground: Hills(GameData.battles.arenas[2].arcade), career: career(), seed: 5)
        XCTAssertNil(g.world.lights)
        var f = Frame(), sight = g.world.choice.weather.sight
        for _ in 0..<(290 * 60) {
            g.world.player.hp = g.world.player.spec.hp
            if let o = g.offer { g.choose(o[0]) }
            f = g.advance(1 / 60, input: PlayerInput())
            XCTAssertLessThanOrEqual(g.world.choice.weather.sight, sight + 0.1); sight = g.world.choice.weather.sight
            if g.result != nil { break }
        }
        print("clock \(f.conditions.clock), \(f.conditions.time), sight \(sight)")
        XCTAssertGreaterThan(f.conditions.clock, 2.4)
        if f.conditions.clock > 2.5 { XCTAssertEqual(f.conditions.time, .night); XCTAssert(g.world.dark && g.world.lights != nil) }
        XCTAssertEqual(WeatherRules(.rain, clock: 3).day, WeatherRules(.rain, .night).day)
    }
    /// The battery: fixed on the ground, with shells that burst near the enemy, and one gun less for each time it is hit.
    func testBattery() {
        let b = GameData.battles.historic.first { $0.id == "hist-rovira" }!
        let g = Game(GameChoice(battle: b.id, plane: .i16), ground: Hills(b.arcade), career: career(), seed: 5)
        let w = g.world, at = w.post!.eye
        var bot = Bot(), shots = 0, f = Frame()
        for _ in 0..<(60 * 60) {
            if let o = g.offer { XCTAssert(o.allSatisfy { !["regen", "leech", "wingman", "life", "speed"].contains($0.id) }); g.choose(o[0]) }
            f = g.advance(1 / 60, input: bot.input(g))
            shots += f.sounds.filter { $0.kind == .cannon }.count
            if g.result != nil { break }
        }
        XCTAssertGreaterThan(shots, 10)
        XCTAssertGreaterThan(w.playerKills, 0)
        XCTAssertLessThan(distance(w.player.pos, w.post!.eye), 0.01); XCTAssertLessThan(distance(at, w.post!.eye), 3)
        XCTAssertNotNil(f.hud.battery)
        XCTAssertEqual(f.ground.filter { $0.kind == .battery }.count, 4)
        XCTAssertFalse(f.planes.contains { $0.isPlayer })
        let left = w.lives
        w.player.hp = 0.01
        if w.player.alive { w.wound(w.player, 50, nil); XCTAssertEqual(w.player.state, .gone); XCTAssertEqual(w.lives, left - 1) }
    }
    func testDaily() { XCTAssertNotNil(play(GameChoice(battle: "daily", plane: .spitfire)).result) }

    /// Everything at once: 60 aircraft in the air, bosses, ground forces and bad weather.
    func testLargest() {
        let b = GameData.battles.quick.first { $0.id == "quick-montserrat" }!
        for (weather, time, all, real) in [(WeatherID.sunny, TimeOfDay.day, false, false), (.storm, .night, false, false), (.snow, .dusk, true, false), (.rain, .dawn, false, true)] {
            var c = choice(b, real, .spitfire)
            c.planes = 100; c.blue = 50; c.freeForAll = all; c.weather = weather; c.time = time; c.difficulty = .hard
            if !all { c.bosses = [.hydra, .titan, .me323, .zeppelin]; c.ground = 9 }
            let r = play(c)
            XCTAssertNotNil(r.result)
            XCTAssertLessThan(r.mean, 1, "ms per step, optimised (Package.swift)")
            print("  brought down: \(r.game.world.felled.map(\.rawValue)), \(weather) \(time)")
        }
    }
    /// The time of a step with 60 aircraft that stay in the air, and nothing else measured.
    func testSpeed() {
        let b = GameData.battles.quick.first { $0.id == "quick-montserrat" }!
        var c = choice(b, false, .spitfire)
        c.planes = 60; c.blue = 30; c.weather = .storm
        let g = Game(c, ground: Hills(b.arcade), career: career(), seed: 3)
        var times: [Double] = [], i = PlayerInput()
        i.fire = true
        for n in 0..<3600 {
            for p in g.world.planes where p.state == .flying { p.hp = p.spec.hp; p.harm.repair(1) }
            i.roll = sin(Float(n) / 90)
            let start = DispatchTime.now().uptimeNanoseconds
            _ = g.advance(1 / 60, input: i)
            times.append(Double(DispatchTime.now().uptimeNanoseconds - start) / 1e6)
        }
        times.sort()
        print(String(format: "%d aircraft alive: median %.3f ms, 99%% %.3f, worst %.3f", g.world.planes.filter(\.alive).count, times[1800], times[3564], times[3599]))
        XCTAssertLessThan(times[3564], 4)
    }
    /// With one enemy left for many, those who have to wait don't all fly round the same circle.
    func testIdlePilotsSpreadOut() {
        let b = GameData.battles.quick.first { $0.id == "quick-pedraforca" }!
        var c = choice(b, false, .spitfire)
        c.planes = 80; c.blue = 40
        let g = Game(c, ground: Hills(b.arcade), career: career(), seed: 5)
        for n in 0..<60 * 70 {
            if n == 600 { for p in g.world.planes.filter({ $0.side == RED && $0.alive }).dropFirst() { g.world.hurt(p, 1e6, nil) } }
            for p in g.world.planes where p.state == .flying { p.hp = p.spec.hp }
            _ = g.advance(1 / 60, input: PlayerInput())
        }
        let idle = g.world.planes.filter { $0.side == BLUE && $0.alive && $0 !== g.world.player && $0.pilot.target == nil }
        XCTAssertGreaterThan(idle.count, 8)
        let far = idle.map { ($0.pos - $0.pilot.orders.goal).flatLen }, mean = far.reduce(0, +) / Float(far.count), spread = (far.reduce(0) { $0 + ($1 - mean) * ($1 - mean) } / Float(far.count)).squareRoot()
        print("IDLE \(idle.count): \(mean) m from the middle, give or take \(spread); at the edge \(far.max()!) of \(b.arcade.radius)")
        XCTAssertGreaterThan(spread, 450)
        XCTAssertLessThan(far.max()!, b.arcade.radius)
    }
    /// Hits are kept with the aircraft, up to a limit, and repairs take them away.
    func testHitsLeaveMarks() {
        let b = GameData.battles.quick.first { $0.id == "quick-pedraforca" }!
        let g = Game(choice(b, false, .spitfire), ground: Hills(b.arcade), career: career(), seed: 5)
        var bot = Bot(), most = 0, marks = 0
        for _ in 0..<60 * 60 where g.result == nil {
            let f = g.advance(1 / 60, input: bot.input(g))
            for p in f.planes { most = max(most, p.hits.count); XCTAssertEqual(Set(p.hits.map(\.id)).count, p.hits.count) }
            marks = max(marks, f.planes.filter { !$0.hits.isEmpty }.count)
        }
        XCTAssertGreaterThan(marks, 3)
        XCTAssertLessThanOrEqual(most, Hit.most)
        let p = g.world.planes.first { $0.boss == nil }!
        p.harm.repair(1)
        XCTAssertTrue(p.harm.hits.isEmpty)
        for _ in 0..<10 { p.harm.mark(.zero, Vec3(0, 0, -1), 0.3, burnt: false) }
        p.harm.repair(0.45)
        XCTAssertEqual(p.harm.hits.count, 5)
    }
    func testSameSeedSameBattle() {
        func run() -> [Float] {
            var c = GameChoice(battle: "quick-nuria", plane: .zero)
            c.weather = .storm
            let g = Game(c, ground: Hills(GameData.battles.quick[3].arcade), career: career(), seed: 99)
            var bot = Bot(), out: [Float] = []
            for _ in 0..<1500 { let f = g.advance(1 / 60, input: bot.input(g)); out.append(f.planes.reduce(0) { $0 + $1.position.x + $1.position.z }) }
            return out
        }
        XCTAssertEqual(run(), run())
    }
    /// The screen can show 30, 60 or 120 pictures a second: the battle takes as long, and things move evenly.
    func testAnyFrameRate() {
        for rate: Float in [30, 60, 75, 120] {
            let g = Game(GameChoice(battle: "montserrat", plane: .spitfire), ground: Hills(GameData.battles.arenas[2].arcade), career: career(), seed: 5)
            var last: Vec3?, least = Float.infinity, most: Float = 0
            for n in 0..<Int(rate * 2) {
                let f = g.advance(1 / rate, input: PlayerInput()), me = f.planes.first { $0.isPlayer }!
                if let last, n > Int(rate) { let v = distance(last, me.position) * rate; least = min(least, v); most = max(most, v) }
                last = me.position
            }
            print("\(rate) Hz: \(g.world.time) s, speed between \(least) and \(most) m/s")
            XCTAssertEqual(g.world.time, 2, accuracy: 0.05)
            XCTAssertLessThan(most / least, 1.05)
        }
    }
    func testControls() {
        let rules = GameData.battles.arenas[2].arcade, g = Game(GameChoice(battle: "montserrat", plane: .spitfire), ground: Hills(rules), career: career(), seed: 5)
        func run(_ s: Float, _ i: PlayerInput) -> Frame { var f = Frame(); for _ in 0..<Int(s * 60) { f = g.advance(1 / 60, input: i) }; return f }
        func heading(_ f: Frame) -> Float { f.hud.heading }
        var i = PlayerInput(), f = run(0.5, i)
        let start = heading(f)
        i.roll = 1
        f = run(1, i)
        var turned = heading(f) - start; turned -= 360 * (turned / 360).rounded()
        XCTAssertGreaterThan(turned, 20, "the stick to the right turns right")
        i = PlayerInput(); i.pitch = 1
        f = run(1, i)
        XCTAssertGreaterThan(f.planes.first { $0.isPlayer }!.velocity.z, 20, "up climbs")
        // The aircraft is in the middle of the picture, a bit below, and the camera behind it.
        i = PlayerInput(); f = run(1.5, i)
        let me = f.planes.first { $0.isPlayer }!, seen = f.camera.orientation.inverse.act(me.position - f.camera.position)
        XCTAssertLessThan(seen.z, -8); XCTAssertLessThan(abs(seen.x), 3); XCTAssertLessThan(seen.y, 0); XCTAssertGreaterThan(seen.y, -8)
        XCTAssertLessThan(abs(f.camera.right.z), 0.1)
        // Cockpit: at the pilot's eyes, looking ahead.
        i.nextView = true; f = g.advance(1 / 60, input: i); i.nextView = false; f = run(0.2, i)
        let pilot = f.planes.first { $0.isPlayer }!
        XCTAssert(g.inCockpit && pilot.hidden)
        XCTAssertGreaterThan(dot(f.camera.forward, pilot.orientation.act([1, 0, 0])), 0.999)
        // Looking to the right.
        i.look = [.pi / 2, 0]; f = run(1.5, i)
        XCTAssertGreaterThan(dot(f.camera.forward, -f.planes.first { $0.isPlayer }!.orientation.act([0, 1, 0])), 0.95)
        // Paused: nothing moves.
        g.paused = true
        let a = run(0.5, i), b = run(0.5, i)
        XCTAssertEqual(a.dt, 0); XCTAssertEqual(a.time, b.time)
        XCTAssertEqual(a.planes.map(\.position), b.planes.map(\.position))
    }
    /// Between waves: kill camera, then the cards, and the battle waits for the choice.
    func testBetweenWaves() {
        let b = GameData.battles.arenas[2], g = Game(GameChoice(battle: b.id, plane: .spitfire), ground: Hills(b.arcade), career: career(), seed: 11)
        var bot = Bot(), cinema = false, slow = false, n = 0
        while g.offer == nil && n < 60 * 300 {
            let f = g.advance(1 / 60, input: bot.input(g))
            if f.hud.cinema { cinema = true; if f.dt < 0.006 && f.dt > 0 { slow = true } }
            n += 1
        }
        XCTAssert(cinema && slow, "no kill camera")
        let o = g.offer ?? []
        XCTAssertEqual(o.count, 3)
        let t0 = g.world.time
        for _ in 0..<60 { XCTAssertEqual(g.advance(1 / 60, input: PlayerInput()).dt, 0) }
        XCTAssertEqual(g.world.time, t0)
        guard let first = o.first else { return }
        g.choose(first)
        XCTAssertNil(g.offer)
        XCTAssertEqual(g.level(of: first), 1)
        let f = g.advance(1 / 60, input: PlayerInput())
        XCTAssert(f.sounds.contains { $0.kind == .upgrade } && f.hud.banner?.contains(t(first.name)) == true)
        for _ in 0..<240 { _ = g.advance(1 / 60, input: PlayerInput()) }
        XCTAssertEqual(g.world.wave, 2)
    }
    func testNothingIsKept() {
        weak var world: World?, plane: Plane?
        autoreleasepool {
            var c = GameChoice(battle: "quick-montserrat", plane: .spitfire)
            c.planes = 40; c.blue = 20
            let r = play(c, limit: 40)
            world = r.game.world; plane = r.game.world.planes.last
        }
        XCTAssertNil(world); XCTAssertNil(plane)
    }

    /// Averages over many battles, to compare with the web game's own code flown by the same bot.
    /// SIM_COMPARE="battle plane realistic(0/1) skill planes blue runs [ffa]; ..."
    func testCompare() throws {
        guard let text = ProcessInfo.processInfo.environment["SIM_COMPARE"] else { throw XCTSkip("only when asked for") }
        for line in text.split(separator: ";") {
            let a = line.split(separator: " ").map(String.init), runs = Int(a[6])!
            var c = GameChoice(battle: a[0], plane: PlaneID(rawValue: a[1])!)
            c.realistic = a[2] == "1"
            c.difficulty = ["0.2": .easy, "0.5": .normal, "0.85": .hard][a[3]] ?? .ace
            c.planes = Int(a[4])!; c.blue = Int(a[5])!; c.freeForAll = a.count > 7
            var sum = [Float](repeating: 0, count: 9), whys: [String: Int] = [:]
            for run in 0..<runs {
                let ground = Hills(GameData.battles.all.first { $0.id == c.battle }!.arcade), g = Game(c, ground: ground, career: career(), seed: UInt64(run) * 77 + seed)
                g.world.clouds.cover = 0
                g.killCamera = false
                var bot = Bot(), t: Float = 0
                while g.result == nil && t < 2400 {
                    if let o = g.offer { g.choose(o.randomElement()!) }
                    let i = bot.input(g)
                    if g.world.player.state == .flying, let g0 = g.world.ground(g.world.player.pos.x, g.world.player.pos.y), g.world.player.pos.z < g0 + 1.4, c.realistic { whys["low", default: 0] += 1 }
                    for l in g.advance(1 / 60, input: i).hud.feed.suffix(1) where l == "You crashed" { whys["crashed frames", default: 0] += 1 }
                    if g.world.outcome == .running { t += 1 / 60 }
                }
                let w = g.world
                for (k, v) in [w.outcome == .won ? 1 : 0, t, Float(w.wave), Float(w.playerKills), Float(w.ownLosses), Float(w.losses.blue), Float(w.losses.red), Float(w.score)].enumerated() { sum[k] += v / Float(runs) }
            }
            print(String(format: "SWIFT %@: won %.2f, %.0f s, wave %.1f, kills %.1f, own losses %.1f, blue %.1f, red %.1f, score %.0f %@", String(line), sum[0], sum[1], sum[2], sum[3], sum[4], sum[5], sum[6], sum[7], whys.description))
        }
    }
}
