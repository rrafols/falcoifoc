import Core
import Foundation
import simd

/// What the simulation would say, made up.
struct Scene {
    var name: String, weather = WeatherID.sunny, time = TimeOfDay.day
    var eye = Vec3(-900, -900, 420), look = Vec3(-300, 600, 200), speed: Float = 0
    var planes = 0, fight = false, low = false, night = false, cloudBase: Float = 1900, fence: Float = 0, storm = false, wrecks = false
    var formation = false, boom = false, things = false, parade = false, broken = false, airship = false
    private var dice = SystemRandomNumberGenerator()

    init(_ name: String, _ change: (inout Scene) -> Void = { _ in }) { self.name = name; change(&self) }

    @MainActor static let all: [Scene] = [
        Scene("day") { $0.planes = 6; $0.formation = true },
        Scene("dusk") { $0.time = .dusk; $0.planes = 6; $0.formation = true; $0.eye = [300, 900, 420]; $0.look = [-900, 200, 380] },
        Scene("dawn") { $0.time = .dawn; $0.planes = 6; $0.formation = true; $0.look = [900, -100, 200]; $0.eye = [-700, 300, 330] },
        Scene("night") { $0.time = .night; $0.planes = 8; $0.formation = true; $0.night = true; $0.wrecks = true; $0.eye = [-1100, -900, 300]; $0.look = [-300, 300, 380] },
        Scene("rain") { $0.weather = .rain; $0.planes = 6; $0.formation = true; $0.speed = 90; $0.cloudBase = 700 },
        Scene("storm") { $0.weather = .storm; $0.planes = 6; $0.formation = true; $0.storm = true; $0.speed = 90; $0.cloudBase = 900; $0.look = [600, 600, 300] },
        Scene("snow") { $0.weather = .snow; $0.planes = 6; $0.formation = true; $0.speed = 90; $0.cloudBase = 900 },
        Scene("cloudy") { $0.weather = .cloudy; $0.planes = 6; $0.formation = true; $0.cloudBase = 900; $0.look = [-300, 600, 620] },
        Scene("in-clouds") { $0.weather = .cloudy; $0.planes = 10; $0.formation = true; $0.eye = [-900, -900, 1230]; $0.look = [-300, 600, 1210]; $0.cloudBase = 900; $0.speed = 100 },
        Scene("above-clouds") { $0.planes = 10; $0.formation = true; $0.eye = [-900, -3000, 2350]; $0.look = [-300, 600, 1850]; $0.cloudBase = 1100; $0.speed = 100; $0.weather = .cloudy },
        Scene("sea") { $0.low = true; $0.planes = 2; $0.formation = true; $0.eye = [900, -900, 7]; $0.look = [500, 900, 9]; $0.speed = 60 },
        Scene("sea-storm") { $0.weather = .storm; $0.low = true; $0.planes = 2; $0.formation = true; $0.eye = [900, -900, 12]; $0.look = [1100, 900, 12]; $0.speed = 60 },
        Scene("sea-sun") { $0.time = .dusk; $0.eye = [1500, 300, 60]; $0.look = [-300, -500, 20]; $0.low = true },
        Scene("dogfight") { $0.fight = true; $0.planes = 40; $0.eye = [-900, -900, 480]; $0.look = [-300, 600, 430]; $0.wrecks = true },
        Scene("dogfight-night") { $0.fight = true; $0.planes = 40; $0.eye = [-900, -900, 480]; $0.look = [-300, 600, 430]; $0.wrecks = true; $0.time = .night; $0.night = true },
        Scene("explosion") { $0.boom = true; $0.planes = 2; $0.formation = true; $0.eye = [-700, -300, 60]; $0.look = [-640, 0, 25] },
        Scene("shadow") { $0.planes = 1; $0.formation = true; $0.eye = [-1200, -600, 60]; $0.look = [-1150, -400, 25]; $0.cloudBase = 3000 },
        Scene("shadow-high") { $0.planes = 3; $0.formation = true; $0.eye = [-1200, -700, 240]; $0.look = [-1100, -400, 80]; $0.cloudBase = 3000 },
        Scene("close") { $0.planes = 1; $0.formation = true; $0.eye = [-1200, -600, 400]; $0.look = [-1150, -400, 390] },
        Scene("ground") { $0.eye = [-1010, -330, 40]; $0.look = [-1060, -420, 12]; $0.things = true; $0.cloudBase = 3000 },
        Scene("ground-top") { $0.eye = [-1010, -380, 130]; $0.look = [-1050, -405, 12]; $0.things = true; $0.cloudBase = 3000 },
        Scene("models") { $0.eye = [-1200, -600, 400]; $0.look = [-1150, -400, 395]; $0.parade = true; $0.planes = 12 },
        Scene("damage") { $0.eye = [-1200, -600, 400]; $0.look = [-1150, -400, 395]; $0.parade = true; $0.planes = 6; $0.broken = true },
        Scene("airship") { $0.eye = [-1200, -600, 400]; $0.look = [-1150, -400, 395]; $0.parade = true; $0.planes = 1; $0.airship = true; $0.time = .dusk },
        Scene("fence") { $0.planes = 2; $0.formation = true; $0.fence = 1500; $0.look = [-1300, -1100, 380] },
    ]

    mutating func frame(_ i: Int) -> Frame {
        var f = Frame()
        let dt: Float = 1 / 60, t = Float(i) * dt
        func r(_ a: Float, _ b: Float) -> Float { Float.random(in: a...b) }
        func ball(_ s: Float) -> Vec3 { Vec3(r(-1, 1), r(-1, 1), r(-1, 1)) * s }
        f.time = Double(t); f.dt = dt
        f.conditions = Conditions(weather: weather, time: time)
        f.fence = fence
        let ahead = normalize(look - eye), at = eye + ahead * speed * t
        let z = -ahead, x = normalize(cross(Vec3(0, 0, 1), z))
        f.camera = CameraState(position: at, orientation: Quat(float3x3(x, cross(z, x), z)), fov: 1.05)
        func facing(_ v: Vec3, bank: Float) -> Quat {
            let a = normalize(v), left = normalize(cross(Vec3(0, 0, 1), a))
            return Quat(float3x3(a, left, cross(a, left))) * Quat(angle: bank, axis: [1, 0, 0])
        }
        if storm {
            let k = i % 75
            f.conditions.flash = max(0, 1 - Float(k) / 23)
            f.conditions.strike = eye + ahead * 1500 + Vec3(200, -100, -300)
        }
        for k in 0..<planes {
            let n = Float(k), kind: PlaneID = k % 7 == 6 ? .he111 : k % 2 == 0 ? .bf109 : .spitfire, side: Side = k % 2 == 0 ? .nat : .rep
            var p: Vec3, v: Vec3, bank: Float
            if fight {
                let a = n * 2.4 + t * (0.25 + 0.02 * n) * (k % 2 == 0 ? 1 : -1), R = 60 + 14 * fmodf(n, 12), s: Float = k % 2 == 0 ? 1 : -1
                p = eye + ahead * (230 + 6 * n) + Vec3(cosf(a) * R, sinf(a) * R, 50 * sinf(n * 1.7 + t * 0.4))
                v = Vec3(-sinf(a) * s, cosf(a) * s, 0.2 * cosf(n * 1.7 + t * 0.4)) * 110
                bank = -s * 1.0
            } else {
                let row = Float((k + 1) / 2) * (k % 2 == 0 ? 1 : -1), course = normalize(ahead + x * 0.35)
                p = at + ahead * (planes == 1 ? 22 : 26 + 15 * abs(row)) + x * (row * 16 - 4) + Vec3(0, 0, 1) * (planes == 1 ? -3 : -2 + 2 * sinf(n))
                if low { p.z = 9 + 5 * n }
                v = course * 90
                bank = 0.3 * sinf(t * 1.3 + n) - 0.25
            }
            var q = PlaneInstance(id: k + 1, plane: kind, side: side, paint: side == .nat ? .red : .blue, position: p, orientation: facing(v, bank: bank), velocity: v)
            q.pitch = sinf(t * 2); q.roll = cosf(t * 2.3); q.yaw = sinf(t * 1.1)
            q.boosting = k % 3 == 1
            if parade {
                let kinds: [PlaneID] = [.me262, .p38, .f4u, .b17, .i16, .ho229, .zero, .do335, .me323, .cr32, .ju87, .mosquito]
                q.plane = airship ? .zeppelin : kinds[k]; q.paint = [.silver, .blue, .red, .desert, .rep, .natSplinter][k % 6]; q.boosting = true
                q.position = airship ? at + ahead * 260 + x * 20 : at + ahead * (24 + Float(k / 4) * 20) + x * ((Float(k % 4) - 1.5) * (14 + Float(k / 4) * 9)) + Vec3(0, 0, Float(k / 4) * 9 - 5)
                q.orientation = facing(ahead * 0.6 - x * 0.8 * (airship ? -1 : 1), bank: k % 2 == 0 ? 0.35 : -0.5)
                if airship { q.burntCells = [2, 3, 7] }
                if broken { q.missing = [[.wingL], [.tail], [.tipR], [.wingR], [], [.tipL]][k]; q.deadEngines = k % 2 == 0 ? [0] : []; q.damage = Float(k) * 0.2
                    if let s = q.missing.first { f.bodies.append(BodyInstance(kind: .section(q.plane, s, q.paint), position: q.position + Vec3(0, 0, 6), orientation: q.orientation * Quat(angle: t, axis: [1, 0, 0]))) } }
            }
            if fight {
                if k % 6 == 2 { q.damage = 0.75; if k % 12 == 2 { q.missing = [.tipL] } }
                if k % 6 == 2 {
                    for _ in 0..<2 {
                        let g: Float = 0.035
                        f.puffs.append(Puff(position: p - v * dt * r(0, 1) + ball(1), velocity: v * 0.12 + ball(1), size: 3, grow: 5, life: 4, color: [g, g, g], to: Vec3(repeating: g + 0.12), alpha: 0.5, drag: 1))
                        f.puffs.append(Puff(position: p - v * dt * r(0, 1) + ball(1), velocity: v * 0.75 + ball(2), size: 2.4, grow: -3, life: 0.4, color: [1, 0.5, 0.1], to: [0.8, 0.12, 0.01], alpha: 0.8, glows: true))
                    }
                }
                if k % 4 == 0 {
                    for j in 0..<6 { let b = Float(j) * 0.07 + Float(i % 4) * 0.017; f.tracers.append(TracerInstance(position: p + normalize(v) * b * 800 + x * (j % 2 == 0 ? 2 : -2), velocity: normalize(v) * 850, side: side, alpha: 1)) }
                }
                if k < 5 {
                    let m = p + normalize(v) * (30 + fmodf(t, 1) * 150)
                    f.bodies.append(BodyInstance(kind: .missile, position: m, orientation: facing(v, bank: 0)))
                    f.puffs.append(Puff(position: m - normalize(v) * 2, size: 0.7, grow: 1.6, life: 1.5, color: [0.85, 0.85, 0.86], alpha: 0.5, drag: 1))
                }
                if k == 9 { f.bodies.append(BodyInstance(kind: .section(.bf109, .wingL, .red), position: eye + ahead * 60 + Vec3(0, 0, -5), orientation: Quat(angle: t * 3, axis: normalize([1, 2, 0.5])))) }
            }
            f.planes.append(q)
        }
        func explosion(_ at: Vec3, _ s: Float, ground: Bool) {
            for _ in 0..<14 { f.puffs.append(Puff(position: at + ball(s * 0.25), velocity: ball(s * 1.2), size: s * 0.7, grow: s * 1.2, life: r(0.35, 0.7), color: [1, 0.62, 0.2], to: [0.75, 0.13, 0.02], alpha: 0.9, drag: 3, glows: true)) }
            for _ in 0..<18 { f.puffs.append(Puff(position: at + ball(s * 0.3), velocity: ball(s * 0.8), size: s * 0.8, grow: s * 0.45, life: r(2.5, 6), color: [0.09, 0.08, 0.07], to: [0.25, 0.24, 0.23], alpha: 0.65, drag: 1.4, rise: 1.5)) }
            if ground { for _ in 0..<16 { f.puffs.append(Puff(position: at + ball(s * 0.2), velocity: [0, 0, s * 1.6] + ball(s * 0.9), size: s * 0.5, grow: s * 0.4, life: r(1.5, 3.3), color: [0.3, 0.24, 0.16], alpha: 0.75, drag: 1.2, rise: -6)) } }
            f.sounds.append(SoundEvent(.boom, at: at))
        }
        if fight, i % 22 == 0 { explosion(eye + ahead * r(180, 420) + ball(90), 9, ground: false) }
        if fight, i % 5 == 0 {
            let p = eye + ahead * r(150, 600) + ball(120)
            f.puffs.append(Puff(position: p, size: 5, grow: 30, life: 0.12, color: [1, 0.8, 0.45], alpha: 0.9, glows: true))
            for _ in 0..<6 { f.puffs.append(Puff(position: p + ball(2.5), velocity: ball(5), size: 7, grow: 2.5, life: r(5, 9), color: [0.1, 0.1, 0.1], to: [0.4, 0.4, 0.42], alpha: 0.55, drag: 2)) }
        }
        if boom {
            if i % 60 == 78 % 60 { explosion([-655, -60, 14], 9, ground: true) }
            if i == 50 { explosion([-600, 20, 14], 7, ground: true) }
        }
        func thing(_ id: Int, _ k: GroundInstance.Kind, _ p: Vec3, _ h: Float, _ d: Float = 0, aim: Vec3? = nil) { f.ground.append(GroundInstance(id: id, kind: k, side: .rep, position: p, heading: h, damage: d, aim: aim)) }
        if low { thing(100, .ship, [760 + t * 8, 300, 0], 0.0); thing(101, .boat, [840, -520 + t * 9, 0], .pi / 2) }
        if low, i % 80 == 20 {
            let p = Vec3(840, -640, 0)
            f.sounds.append(SoundEvent(.splash, at: p))
            for _ in 0..<24 { let s: Float = 9; f.puffs.append(Puff(position: p + Vec3(r(-1, 1), r(-1, 1), 0.5), velocity: [r(-1.4, 1.4), r(-1.4, 1.4), 3 * r(3, 10)], size: s * 0.22, grow: s * 0.26, life: r(1.3, 2.6), color: [0.62, 0.68, 0.71], to: [0.5, 0.57, 0.6], alpha: 0.75, drag: 0.35, rise: -9.8)) }
        }
        if wrecks || boom || name == "day" || name.hasPrefix("shadow") {
            for k in 0..<8 {
                let x = -1150 + 45 * Float(k), y = -420 + 14 * sinf(Float(k) * 2)
                let burnt = wrecks && k % 3 == 1
                thing(200 + k, .truck, ground([x, y, 0]), 0.2, burnt ? 1 : 0)
                if burnt, i % 6 == 0 {
                    f.puffs.append(Puff(position: ground([x, y, 0]) + ball(1), velocity: [2.2, 1, 7], size: 4, grow: 2.5, life: 8, color: [0.03, 0.028, 0.026], to: [0.075, 0.072, 0.07], alpha: 0.6, drag: 0.08))
                    f.puffs.append(Puff(position: ground([x, y, 0]) + ball(1), velocity: [0.6, 0.3, 5], size: 2.7, grow: -2.7, life: 0.65, color: [1, 0.5, 0.1], to: [0.8, 0.12, 0.01], alpha: 0.8, glows: true))
                }
            }
        }
        if things {
            let kinds: [GroundInstance.Kind] = [.truck, .gun, .parked(.bf109), .searchlight, .camp, .airfield, .station, .positions, .bridge(length: 56, gaps: [10]), .truck]
            for (k, kind) in kinds.enumerated() { thing(500 + k, kind, ground([-1100 + 22 * Float(k % 5), -430 + 40 * Float(k / 5), 0]), 0.4, k == 9 ? 1 : 0, aim: [0, 0.3, 1]) }
        }
        if night {
            for k in 0..<4 { let p = ground([-1000 + 420 * Float(k), 100 + 160 * Float(k % 2), 0]); thing(300 + k, .searchlight, p, 0, aim: k == 1 ? f.planes[2].position : p + Vec3(sinf(t * 0.3 + Float(k)) * 700, cosf(t * 0.2 + Float(k) * 2) * 500, 1500)) }
        }
        return f
    }
}
import RenderFakes
/// On the ground there.
func ground(_ p: Vec3) -> Vec3 { Vec3(p.x, p.y, max(0, FakeTerrain.level(p.x, p.y))) }
