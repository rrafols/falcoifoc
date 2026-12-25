// What the player hears: turns each Frame into numbers and events for the audio thread (combat/src/audio.ts, and
// where main.ts uses it).
import Core
import Foundation
import simd

@MainActor public final class SoundEngine: GameAudio {
    /// As in the web game when it is played for the first time.
    public var effectsVolume: Float = 0.6 { didSet { link.set(.effectsVolume, clamp(effectsVolume)) } }
    public var musicVolume: Float = 0.5 { didSet { link.set(.musicVolume, clamp(musicVolume)) } }
    /// The radio calls, said by the device's own voice. 0 = only the captions.
    public var radioVolume: Float = 0.8 { didSet { radio.volume = clamp(radioVolume) } }

    let synth: Synth
    private var link: Link { synth.link }
    private let output: Output?
    private let radio = RadioVoice()
    private var random: Random

    private static let soundSpeed: Float = 340
    private var paused = false
    /// Seconds of the game, but it goes on while the game waits.
    private var clock: Double = 0
    private var lastTime: Double = -1
    /// Frames in a row in which no time has passed.
    private var still = 0
    private var booms: [Double] = [], distant: [Double] = []
    private var lastHit = -1.0, nextShot = 0.0
    private var heat: Float = 0, ammo: Int?, jammed = false
    private var lit = false, thunderAt = -99.0, thunderPlace = Vec3.zero
    private var over = false, enemies = 0, clearedAt: Double?, mostLives = 0, nearAt = -99.0
    private var caption = "", said = false
    private struct Slot { var id: Int?, freeAt = 0.0 }
    private var slots = [Slot](repeating: Slot(), count: Link.others)
    private var near: [(d: Float, i: Int)] = []

    /// Opens the sound card in the background and starts the music of the menu.
    public convenience init() {
        self.init(speaker: true, seed: UInt64.random(in: 1 ... .max))
        output?.start()
    }
    /// `speaker: false` = someone else asks the synth for the sound: the tests.
    init(speaker: Bool, seed: UInt64) {
        synth = Synth(seed: seed)
        random = Random(seed ^ 0x9E37_79B9)
        output = speaker ? Output(synth) : nil
        booms.reserveCapacity(32); distant.reserveCapacity(32); near.reserveCapacity(80)
        link.set(.effectsVolume, effectsVolume)
        link.set(.musicVolume, musicVolume)
        link.set(.effects, 1)
        if speaker {
            radio.ended = { [weak self] in self?.squelch(end: true) }
            radio.prepare()
        }
    }

    // ---- GameAudio ----

    /// The game's sounds stop where they are; the music goes on, calm, as in the web game.
    public func pause() {
        paused = true
        link.set(.effects, 0)
        link.set(.level, 0)
        radio.hush()
    }
    public func resume() {
        paused = false
        link.set(.effects, 1)
    }

    /// The phrase of victory or defeat. The events do the same; whichever comes first counts, once per game.
    public func finish(won: Bool) {
        guard !over else { return }
        over = true
        clearedAt = nil
        link.send(Event(kind: won ? .won : .lost))
    }

    public func update(_ frame: Frame?) {
        guard let frame else {
            if lastTime >= 0 { leave() }
            link.set(.level, 0)
            return
        }
        if frame.time < lastTime { leave() }
        lastTime = frame.time
        clock += frame.dt > 0 ? Double(frame.dt) : 1.0 / 60
        still = frame.dt > 0 ? 0 : still + 1

        let me = frame.planes.first { $0.isPlayer && $0.damage < 1 }
        // Without time there is no noise: the game is waiting for the player to choose.
        let running = still < 4
        engine(running ? me : nil, frame)
        others(running ? me : nil, frame, running)
        weather(frame, running)
        warnings(frame, running && me != nil)
        for s in frame.sounds { play(s, frame, me) }
        shots(frame, running ? me : nil)
        radioCalls(frame)
        if !paused { music(frame, me) }
    }

    /// Back to the menu, or another game.
    private func leave() {
        lastTime = -1
        still = 0
        booms.removeAll(keepingCapacity: true); distant.removeAll(keepingCapacity: true)
        heat = 0; ammo = nil; jammed = false; lit = false; thunderAt = -99
        over = false; enemies = 0; clearedAt = nil; mostLives = 0; nearAt = -99; nextShot = 0
        for p in [Param.engineGain, .roarGain, .whineGain, .windGain, .rainGain, .sirenGain, .stallGain] { link.set(p, 0) }
        for i in slots.indices { release(i) }
        link.send(Event(kind: .forget))
        caption = ""
        radio.hush()
    }

    // ---- What goes on ----

    private func engine(_ me: PlaneInstance?, _ frame: Frame) {
        guard let me else {
            for p in [Param.engineGain, .roarGain, .whineGain, .windGain] { link.set(p, 0) }
            return
        }
        let sound = EngineSound(me.plane), speed = simd_length(me.velocity)
        let alive = max(0, Float(sound.count - me.deadEngines.count) / Float(sound.count))
        let power = max(0.15, clamp(me.throttle)), boost: Float = me.boosting ? 1 : 0
        // From far away (the camera of the last shot), it is one more aircraft.
        let far = 1 / (1 + max(0, simd_distance(frame.camera.position, me.position) - 60) / 60)
        let on: Float = alive > 0 ? far : 0

        // The web game's formula, for one engine: 42 + 48 * power + speed * 0.12 Hz.
        link.set(.engineFrequency, (42 + 48 * power + speed * 0.12) * sound.pitch * (1 + 0.06 * boost))
        link.set(.engineCutoff, (220 + 520 * power) * sound.bright * (1 + 0.4 * boost))
        let piston = sound.kind == .piston, left = Float(sound.count) * alive
        link.set(.engineGain, piston ? (0.07 + 0.11 * power) * (1 + 0.12 * boost) * on : 0)
        link.set(.engineSecond, left >= 2 ? 0.9 : 0)
        link.set(.engineThird, left >= 3 ? 0.8 : 0)
        switch sound.kind {
        case .piston:
            // The exhausts, with everything open.
            link.set(.roarCutoff, 900)
            link.set(.roarGain, 0.12 * boost * on)
            link.set(.whineGain, 0)
        case .jet:
            link.set(.roarCutoff, 350 + 1100 * power + 900 * boost)
            link.set(.roarGain, (0.13 + 0.2 * power + 0.1 * boost) * on * (0.6 + 0.4 * alive))
            link.set(.whineFrequency, 1100 + 1500 * power + 250 * boost + speed)
            link.set(.whineGain, (0.006 + 0.01 * power) * on)
        case .rocket:
            link.set(.roarCutoff, 260 + 700 * power + 700 * boost)
            link.set(.roarGain, (0.16 + 0.32 * power + 0.12 * boost) * on)
            link.set(.whineGain, 0)
        }
        link.set(.windFrequency, 300 + speed * 6)
        link.set(.windGain, min(0.35, (speed / 170) * (speed / 170) * 0.3) * far)
    }

    /// Aircraft passing by, with their pitch falling as they go, and the siren of a dive bomber. Not in the web game,
    /// but for the siren.
    private func others(_ me: PlaneInstance?, _ frame: Frame, _ running: Bool) {
        let ear = frame.camera.position, right = frame.camera.right
        let moving = me.map { simd_distance($0.position, ear) < 80 ? $0.velocity : .zero } ?? .zero
        near.removeAll(keepingCapacity: true)
        var diver: (d: Float, i: Int)?
        if running {
            for (i, p) in frame.planes.enumerated() where !p.isPlayer && p.damage < 1 {
                let d = simd_distance(p.position, ear)
                if p.plane == .ju87, d < diver?.d ?? .infinity, p.velocity.z < -0.6 * simd_length(p.velocity), p.velocity.z < -30 { diver = (d, i) }
                guard d < 700, p.deadEngines.count < EngineSound(p.plane).count else { continue }
                // Only the nearest few, in order.
                var k = near.count
                while k > 0 && near[k - 1].d > d { k -= 1 }
                if k < Link.others { near.insert((d, i), at: k); if near.count > Link.others { near.removeLast() } }
            }
        }
        if let diver {
            let p = frame.planes[diver.i]
            link.set(.sirenFrequency, 250 + simd_length(p.velocity) * 4.5)
            link.set(.sirenGain, 0.35 / (1 + diver.d / 500))
            link.set(.sirenPan, simd_dot(p.position - ear, right) / max(diver.d, 1) * 0.6)
        } else { link.set(.sirenGain, 0) }

        for s in slots.indices {
            if let id = slots[s].id, !near.contains(where: { frame.planes[$0.i].id == id }) { release(s) }
        }
        for n in near {
            let p = frame.planes[n.i]
            guard let s = slots.firstIndex(where: { $0.id == p.id }) ?? slots.firstIndex(where: { $0.id == nil && $0.freeAt <= clock }) else { continue }
            slots[s].id = p.id
            let sound = EngineSound(p.plane), away = p.position - ear, d = max(n.d, 1)
            // Doppler: how fast the distance grows.
            let leaving = min(max(simd_dot(p.velocity - moving, away / d), -200), 400)
            let shift = Self.soundSpeed / (Self.soundSpeed + leaving), speed = simd_length(p.velocity)
            link.set(.other, s * 5, (42 + 48 * p.throttle + speed * 0.12) * sound.pitch * shift)
            link.set(.other, s * 5 + 1, 0.45 / (1 + powf(d / 60, 1.6)) * (1 - d / 700) * (sound.count > 2 ? 1.4 : 1))
            link.set(.other, s * 5 + 2, (300 + 2200 / (1 + d / 80)) * sound.bright * shift)
            link.set(.other, s * 5 + 3, simd_dot(away, right) / d * 0.85)
            link.set(.other, s * 5 + 4, sound.kind == .piston ? 0.12 : 0.92)
        }
    }
    private func release(_ s: Int) {
        guard slots[s].id != nil else { return }
        slots[s].id = nil
        slots[s].freeAt = clock + 0.9 // until it has faded out
        link.set(.other, s * 5 + 1, 0)
    }

    private func weather(_ frame: Frame, _ running: Bool) {
        // `fall`, less what is snow, and wind / 16: the looks of combat/src/weather.ts.
        let (rain, wind): (Float, Float) = switch frame.conditions.weather {
        case .sunny: (0, 2 / 16)
        case .cloudy: (0, 6 / 16)
        case .rain: (0.7, 9 / 16)
        case .storm: (1, 1)
        case .snow: (0, 7 / 16)
        }
        link.set(.rainGain, running ? rain * 0.11 + wind * 0.02 : 0)
        link.set(.rainFrequency, rain > 0.1 ? 1400 : 500)

        // The flash is known here even if nobody sends the event; and if somebody does, it thunders only once.
        let flash = frame.conditions.flash
        if flash > 0.15 && !lit { thunder(at: frame.conditions.strike ?? frame.camera.position + Vec3(1400, 0, 0), frame) }
        lit = flash > 0.05
    }

    private func thunder(at place: Vec3, _ frame: Frame) {
        if clock - thunderAt < 1 || (clock - thunderAt < 7 && simd_distance(place, thunderPlace) < 50) { return }
        thunderAt = clock
        thunderPlace = place
        let distance = simd_distance(place, frame.camera.position), delay = min(6, distance / Self.soundSpeed)
        let near = 1 / (1 + distance / 1400)
        if distance < 900 { burst(3800, 0.5, 0.35, 0.9 * near, delay: delay) }
        for i in 0..<4 {
            burst(130 + 260 * near * random.next(), 0.5, 1.8 + random.next() * 2, (1.5 - Float(i) * 0.25) * near,
                  pan: (random.next() - 0.5) * 0.7, delay: delay + Float(i) * (0.18 + random.next() * 0.4), attack: i == 0 && distance < 900 ? 0.002 : 0.02)
        }
    }

    /// Stall horn and overheated guns: the web game only shows them.
    private func warnings(_ frame: Frame, _ flying: Bool) {
        link.set(.stallGain, flying && frame.hud.stalling && !frame.hud.cinema ? 0.5 : 0)
        let hot = flying && frame.hud.jammed
        if hot && !jammed {
            // The bolt stays back, and steam.
            burst(900, 4, 0.07, 0.9, .band)
            burst(420, 3, 0.1, 0.9, .band, delay: 0.06)
            burst(5200, 0.8, 1.1, 0.22, .band, delay: 0.1, attack: 0.05, sweep: 0.6)
        }
        jammed = hot
    }

    // ---- What happens ----

    private func burst(_ frequency: Float, _ q: Float, _ length: Float, _ level: Float, _ kind: Event.Kind = .low, pan: Float = 0, delay: Float = 0, attack: Float = 0.0015, sweep: Float = 0.25) {
        // The frequency never goes below 30 Hz.
        link.send(Event(kind: kind, frequency: frequency, sweep: max(sweep, 30 / frequency), q: q, length: length, delay: delay, attack: attack, level: level, pan: pan))
    }

    /// Distance dulls and delays, position pans.
    private func play(_ s: SoundEvent, _ frame: Frame, _ me: PlaneInstance?) {
        let v = s.position - frame.camera.position, d = simd_length(v)
        let pan = min(max(simd_dot(v, frame.camera.right) / max(d, 1) * 0.9, -0.8), 0.8)
        let near = 1 / (1 + d / 160), delay = min(2.5, d / Self.soundSpeed)
        switch s.kind {
        case .boom, .flak:
            // In huge fights only the closest explosions: dozens at once are just noise, and work.
            booms.removeAll { clock - $0 >= 0.6 }
            if d > 3500 || (booms.count >= 5 && d > 350) || booms.count >= 12 { return }
            booms.append(clock)
            if s.kind == .boom { burst(900 * near + 120, 0.6, 1.6, 1.5 * near + 0.03, pan: pan, delay: delay) }
            else { burst(500 * near + 150, 0.8, 0.5, 0.9 * near, pan: pan, delay: delay) }
        case .cannon: // the player's battery: a crack, and what the ground does with it
            burst(2600, 0.6, 0.12, 1.1 * near, pan: pan, delay: delay)
            burst(320 * near + 80, 0.7, 0.8, 1.8 * near, pan: pan, delay: delay)
        case .bomb: burst(600 * near + 80, 0.7, 2.4, 2.2 * near + 0.05, pan: pan, delay: delay)
        case .struck: burst(1800, 2, 0.09, 0.5, .band, pan: (random.next() - 0.5) * 0.8)
        case .hit:
            guard clock - lastHit > 0.06 else { return }
            lastHit = clock
            burst(2600, 5, 0.06, 0.22, .band)
        case .gun:
            if let me, simd_distance(me.position, s.position) < 30 { shoot(me, frame); return }
            distant.removeAll { clock - $0 >= 0.5 }
            guard d < 1200, distant.count < 8 else { return }
            distant.append(clock)
            burst(1100 * near + 250, 0.8, 0.1, 0.45 * near, pan: pan, delay: delay)
        case .missile:
            guard d < 1500 else { return }
            burst(1500, 0.7, 0.9, 0.7 * near, .band, pan: pan, delay: delay, attack: 0.03, sweep: 0.2)
            burst(300, 0.7, 0.5, 0.8 * near, pan: pan, delay: delay, attack: 0.01)
        case .thunder: thunder(at: s.position, frame)
        case .splash:
            guard d < 2000 else { return }
            burst(1500, 0.5, 1.1, 0.6 * near, .band, pan: pan, delay: delay, attack: 0.02, sweep: 0.3)
            burst(260, 0.7, 0.6, 1.1 * near, pan: pan, delay: delay)
        case .bounce:
            burst(170, 0.7, 0.3, 1.2)
            burst(700, 3, 0.12, 0.35, .band)
        case .upgrade:
            for (i, n) in [Float(74), 78, 81, 86].enumerated() {
                burst(hertz(n), 1, 0.727, 0.226, .triangle, delay: Float(i) * 0.07, attack: 0.003, sweep: 1)
            }
        case .victory, .defeat:
            finish(won: s.kind == .victory)
        }
    }

    /// The player's guns: from the events, or else from the heat or the rounds that go.
    private func shots(_ frame: Frame, _ me: PlaneInstance?) {
        let hud = frame.hud
        if let me, !hud.jammed, hud.heat > heat + 1e-5 || (ammo ?? 0) > (hud.ammo ?? .max) { shoot(me, frame) }
        heat = hud.heat
        ammo = hud.ammo
    }
    /// Called in every frame while they fire. The shots fall between frames, so that the rhythm is even.
    private func shoot(_ me: PlaneInstance, _ frame: Frame) {
        let dt = Double(max(frame.dt, 1.0 / 120)), wait = nextShot - clock
        guard wait < dt else { return }
        let start = max(wait, 0)
        nextShot = clock + (wait < -dt ? 0 : wait) + 1 / Double(min(me.plane.spec.guns.first?.rate ?? 10, 16))
        burst(1500, 0.8, 0.09, 0.5, pan: (random.next() - 0.5) * 0.2, delay: Float(start))
    }

    /// The click and hiss of a radio before (or after) someone speaks.
    private func squelch(end: Bool) {
        guard !paused else { return }
        burst(end ? 1900 : 2600, 1.6, end ? 0.12 : 0.16, 0.12, .band)
        burst(1200, 9, 0.05, 0.2, .band, delay: end ? 0.1 : 0.14)
    }
    private func radioCalls(_ frame: Frame) {
        guard let call = frame.hud.cinema ? nil : frame.hud.radio else { caption = ""; return }
        guard call.text != caption else { return }
        caption = call.text
        squelch(end: false)
        if output != nil { radio.say(call.text, who: call.who) }
    }

    // ---- Music ----

    /// The more there is going on, the more instruments play.
    private func music(_ frame: Frame, _ me: PlaneInstance?) {
        let hud = frame.hud
        mostLives = max(mostLives, hud.lives)
        // The end of a wave. Not of the last one: that is a victory, and says so itself.
        if enemies > 0 && hud.enemies == 0 && !over && hud.wave > 0 && hud.wave < hud.waves ?? .max { clearedAt = clock + 0.3 }
        if hud.enemies > 0 { clearedAt = nil }
        if let at = clearedAt, clock >= at {
            clearedAt = nil
            if !over && hud.lives > 0 { link.send(Event(kind: .cleared)) }
        }
        enemies = hud.enemies

        var level: Float = 1
        if !over && hud.enemies > 0 {
            // Enemies on their way but still far: not yet a fight.
            let place = me?.position ?? frame.camera.position, side = me?.side ?? .rep
            var closest = Float.infinity
            for p in frame.planes where p.side != side && p.damage < 1 && !p.isPlayer { closest = min(closest, simd_distance(p.position, place)) }
            if closest < 5000 || closest == .infinity { nearAt = clock }
            // In a quick fight there is only one aircraft from the start: that isn't the last one.
            let last = hud.lives == 1 && mostLives > 1
            level = hud.boss != nil || last ? 3 : clock - nearAt < 12 ? 2 : 1
        }
        link.set(.level, level)
    }
    private func clamp(_ v: Float) -> Float { min(max(v.isFinite ? v : 0, 0), 1) }
}
