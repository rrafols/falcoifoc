// One game from start to end: turns what the player does into the controls of the aircraft, runs the battle in fixed steps, and
// tells the others what there is to see, hear and read (the loop of combat/src/main.ts, input.ts and hud.ts).
import Core
import Foundation
import simd

@MainActor public final class Game: GameSession {
    private static let STEP: Float = 1 / 60
    /// Seconds from the end of a wave to the choice of an upgrade, from being shot down to the next aircraft, and from the end
    /// of the battle to the result.
    private static let CARDS_AFTER: Float = 1.1, DOWN: Float = 2.5, END: Float = 5
    /// Fastest turn that the stick asks for, rad/s; how far the aim may be from the nose; and from how near it leans towards the
    /// spot to hit, since thumbs are less exact than a mouse (radians).
    private static let TURNING: Float = 1.9, LEASH: Float = 1.25, SLACK: Float = 0.07, MAGNET: Float = 0.1

    public let battle: Battle, choice: GameChoice
    public var paused = false
    public private(set) var result: GameResult?
    /// Slow motion round the last aircraft of a wave.
    public var killCamera = true
    /// In the cockpit instead of behind the aircraft.
    public private(set) var inCockpit = false
    /// Fingers or a mouse point where to go, and the aim leans towards targets. In realistic flight nothing helps.
    public var aimHelp = true

    let world: World
    private let career: CareerStore, dice: Dice, radio: Radio
    private var conditions: Conditions
    /// Seconds from one hour to the next, if time goes by.
    private let pace: Float?
    private var turning: Float = 0
    private var clock: Double = 0, backlog: Float = 0
    /// Where the player wants to go: radians from east, and up.
    private var azimuth: Float = 0, elevation: Float = 0, leash = Game.LEASH
    /// Things to do once, kept until the next step.
    private var wanted = (missile: false, target: false, view: false), wasFiring = false
    private var locked: Plane?
    private var downFor: Float = 0, endIn: Float?, cards: Float = 0, choosing = false, counted = false
    private var killcam = KillCam(), follower = Follower(), camera = CameraState(), lightning = Lightning()
    private var banner: (text: String, until: Double)?, feed: [(text: String, until: Double)] = []

    /// `ground` must already know the heights round the middle. `seed` makes the game repeat itself for the same input.
    /// `wave` starts later, with some upgrades picked at random; such games don't count for the career.
    public init(_ choice: GameChoice, ground: Ground, career: CareerStore, seed: UInt64? = nil, wave: Int = 1) {
        var choice = choice
        let battle: Battle
        if choice.battle == "daily" {
            let today = career.daily
            battle = today.battle
            choice.plane = today.choice.plane; choice.weather = today.choice.weather; choice.time = today.choice.time; choice.difficulty = .normal
        } else { battle = GameData.battles.all.first { $0.id == choice.battle } ?? GameData.battles.arenas[0] }
        if let only = battle.arcade.planes, !only.contains(choice.plane), let first = only.first { choice.plane = first }
        if let time = battle.arcade.time { choice.time = time }
        self.battle = battle; self.choice = choice; self.career = career
        let dice = Dice(seed ?? .random(in: .min ... .max))
        self.dice = dice
        radio = Radio(dice)
        conditions = Conditions(weather: choice.weather, time: choice.time)
        var s = Settings(plane: choice.plane, paint: choice.paint, skill: [.easy: 0.2, .normal: 0.5, .hard: 0.85, .ace: 1][choice.difficulty] ?? 0.5)
        s.realistic = choice.realistic
        s.planes = max(2, choice.planes); s.blue = min(max(1, choice.blue), s.planes - 1); s.freeForAll = choice.freeForAll
        s.bosses = choice.bosses; s.ground = choice.ground
        if battle.inCampaign {
            if battle.arcade.post == nil { s.stock = max(1, career.campaign.aircraft(choice.plane)) }
            s.crew = career.campaign.crew(battle, choice.plane, chosen: choice.crew).map { CrewMember($0.name, rank: $0.rank) }
        }
        pace = battle.id == "daily" ? nil : battle.arcade.passes ?? (choice.passing && battle.arcade.time == nil ? TimeOfDay.hours : nil)
        s.weather = WeatherRules(choice.weather, choice.time)
        world = World(battle, s, ground, dice)
        if battle.arcade.mode != .quick {
            world.wave = max(1, min(wave, world.waves ?? .max)) - 1
            world.catchUp(world.wave)
            banner = ("\(t(battle.name))\n\(t(battle.orders?.rep ?? ""))", 3)
        }
        whole = wave <= 1
        face(world.player)
    }
    private let whole: Bool

    // ---- For the others ----

    public var offer: [UpgradeInfo]? { choosing ? world.offer : nil }
    /// How many of an upgrade the player already has.
    public func level(of upgrade: UpgradeInfo) -> Int { world.loadout.level(upgrade.id) }
    public func choose(_ upgrade: UpgradeInfo) {
        guard choosing, let u = world.offer?.first(where: { $0.id == upgrade.id }) else { return }
        world.choose(u)
        choosing = false
        cards = 0
        world.sound(.upgrade, world.player.pos)
        announce("\(t(u.name))\n\(t(u.text))", 2.5)
        face(world.player)
    }
    /// The clouds that aircraft hide in: the renderer should draw the same ones.
    public var clouds: CloudMap { world.clouds }
    /// Types of aircraft to have ready: the player's, and the enemies of this wave and the next one.
    public var needed: [(PlaneID, Paint)] {
        var red = world.quick ? quickTypes(choice.plane) + choice.bosses : waveTypes(world.rules, max(1, world.wave)) + waveTypes(world.rules, max(1, world.wave) + 1)
        red = red.reduce(into: []) { if !$0.contains($1) { $0.append($1) } }
        var blue = [(choice.plane, choice.paint)]
        if world.post == nil { blue.append((world.friendly, choice.paint == .own ? .mates : .blue)) }
        if world.rules.strike != nil { blue.append((.sb2, .blue)) }
        return blue + red.map { ($0, .red) }
    }
    /// What needs attention now, the most urgent first, already translated. PULL UP, STALL, TOO FAST, FIRE and ICE are left to the
    /// instruments, which know them from HUDState.
    public var warnings: [String] {
        let w = world, me = w.player!
        var out: [String] = []
        if w.rearming > 0 { out.append(t("Out of ammunition · {n} s", ["n": Int(w.rearming.rounded(.up))])) }
        if me.alive && !w.gunner && w.nearEdge(me) > 0.15 { out.append(t("EDGE OF THE AREA")) }
        if w.divers { out.append(t("DIVE BOMBER GOING DOWN")) }
        if w.low { out.append(t("LOW FLYING")) }
        return out
    }
    /// Convoys: how many lorries there are and have got through.
    public var convoy: String? { world.rules.road == nil ? nil : t("Lorries: {n} on the road   ·   {k} got through, {most} at most", ["n": world.lorries, "k": world.leaked, "most": world.rules.leak ?? 0]) }
    /// Quick fights in which everyone is alone: the player's place by aircraft shot down, and the five best of the others.
    public var ranking: (place: Int, others: [(name: String, kills: Int)])? {
        if !world.freeForAll { return nil }
        let best = world.planes.filter { $0.side == RED && $0.boss == nil && $0.kills > 0 }.sorted { ($0.kills, $1.id) > ($1.kills, $0.id) }
        return (world.place, best.prefix(5).map { ("\($0.name) (\($0.spec.nick))", $0.kills) })
    }

    /// Leaving before the end: the points count, and so do the aircraft lost in the campaign.
    public func leave() { tally(over: false) }

    // ---- The loop ----

    public func advance(_ dt: Float, input: PlayerInput) -> Frame {
        if input.missile { wanted.missile = true }
        if input.nextTarget { wanted.target = true }
        if input.nextView { wanted.view = true }
        let dt = paused || result != nil ? 0 : min(0.1, max(0, dt.isFinite ? dt : 0)), slow = killcam.active ? KillCam.SLOW : 1
        let running = dt > 0 && !choosing
        world.effects.puffs.removeAll(keepingCapacity: true)
        var out = Frame()
        if running {
            if killcam.active && input.fire && !wasFiring && killcam.skippable { endKillcam() }
            wasFiring = input.fire
            // Smaller steps rather than fewer: slow motion stays smooth.
            backlog += dt
            while backlog >= Game.STEP && !choosing {
                backlog -= Game.STEP
                simulate(Game.STEP * slow, input)
            }
            clock += Double(dt * slow)
            if killcam.active && killcam.update(dt) { endKillcam() }
            if let at = lightning.step(dt * slow, world.choice.weather, camera: camera.position, dice) { world.sound(.thunder, at) }
            if !killcam.active { radio.update(dt, world) }
            hear()
        }
        out.time = clock
        out.dt = running ? dt * slow : 0
        place(running ? dt : 0, input)
        show(&out)
        out.sounds = world.sounds
        world.sounds.removeAll(keepingCapacity: true)
        return out
    }

    private func simulate(_ dt: Float, _ input: PlayerInput) {
        let w = world
        act()
        fly(dt, input)
        w.step(dt)
        pass(dt)
        if !choosing { betweenWaves(dt) }
        if let p = locked, !p.alive { locked = nil }
        // Right away: being shot down, or a bounce, changes what the next step does.
        hear()
        if downFor > 0 {
            downFor += dt
            if downFor > Game.DOWN {
                downFor = 0
                if w.outcome == .running {
                    if let next = w.nextPlane() {
                        w.takeOver(next)
                        face(next)
                        announce(w.takeOverText, 3)
                    } else { w.outcome = .lost }
                }
            }
        }
        if w.outcome == .running { return }
        if endIn == nil {
            endIn = Game.END
            let won = w.outcome == .won
            w.sound(won ? .victory : .defeat, w.player.pos)
            announce(won ? wonText : t("Game over"), Game.END)
        }
        endIn = (endIn ?? 0) - dt
        if (endIn ?? 0) <= 0 && result == nil { tally(over: true) }
    }
    /// Time goes by, and with it what can be seen.
    private func pass(_ dt: Float) {
        guard let pace else { return }
        conditions.clock = (conditions.clock + dt / pace).truncatingRemainder(dividingBy: 4)
        turning -= dt
        if turning > 0 { return }
        turning = 0.1
        world.choice.weather = WeatherRules(choice.weather, clock: conditions.clock)
        let now = TimeOfDay(clock: conditions.clock)
        if now == conditions.time { return }
        conditions.time = now
        world.news(t(now == .dawn ? "Day is breaking" : now == .day ? "The sun is up" : now == .dusk ? "The sun is going down" : "Night has fallen"))
    }
    private var wonText: String { !world.quick ? t("All waves cleared") : world.freeForAll ? t("The last one flying") : t("Victory") }

    /// What has happened since the last time.
    private func hear() {
        if world.happenings.isEmpty { return }
        for h in world.happenings {
            switch h {
            case .news(let text): feed = (feed + [(text, clock + 9)]).suffix(6)
            case .announce(let text, let seconds): announce(text, seconds)
            case .bounced: aim(at: world.player.fwd)
            case .playerDown: downFor = 0.001
            case .struckByLightning(let at): lightning.hit(at, seen: camera.position)
                world.sound(.thunder, at)
            }
        }
        world.happenings.removeAll(keepingCapacity: true)
    }
    private func announce(_ text: String, _ seconds: Float) { banner = (text, clock + Double(seconds)) }

    /// After each step: does the kill camera start, or the choice of an upgrade?
    private func betweenWaves(_ dt: Float) {
        let w = world
        if let last = w.finale {
            if killCamera {
                killcam.start(last, from: w.player.pos, w.ground)
                w.shielded = true
            }
            w.finale = nil
        }
        if w.offer == nil { return }
        if cards == 0 { radio.cleared(w) }
        cards = killcam.active ? 0.001 : cards + dt
        // Not while the player is falling: first the next aircraft.
        if cards > Game.CARDS_AFTER && w.player.alive { choosing = true }
    }
    private func endKillcam() {
        killcam.stop()
        world.shielded = false
        face(world.player)
    }

    /// Counts the game for the career: once.
    private func tally(over: Bool) {
        if counted { return }
        counted = true
        let w = world, won = over && w.outcome == .won
        var f = Flown(battle: battle)
        f.weather = choice.weather; f.realistic = choice.realistic
        f.over = over; f.won = won; f.whole = whole
        f.score = w.score; f.kills = w.playerKills; f.groundKills = w.playerGround; f.wave = w.wave; f.bestCombo = w.bestCombo; f.ownLosses = w.ownLosses
        f.allStanding = !w.assets.isEmpty && w.assets.allSatisfy { $0.hp > 0 }
        f.felled = w.felled
        if w.quick { f.planes = choice.planes; f.freeForAll = w.freeForAll }
        f.plane = choice.plane; f.stock = w.stock
        f.crew = (w.crew ?? []).map { ($0.name, $0.kills, $0.fate) }
        let got = (career as? Career)?.finish(f)
        if !over { return }
        let ending = won ? wonText : w.ending.isEmpty ? t("You have no aircraft left.") : w.ending
        result = GameResult(won: won, ending: ending, score: w.score, kills: w.playerKills, groundKills: w.playerGround, wave: w.quick ? 0 : w.wave, bestCombo: Float(w.bestCombo), record: got?.record ?? false, points: got?.points ?? w.score, medals: got?.medals ?? [], unlocked: got?.unlocked ?? [])
        result?.report = got?.report
    }

    // ---- The player ----

    private var steepest: Float { choice.realistic ? 1.45 : 1.15 }
    private func aim(at dir: Vec3) {
        azimuth = atan2(dir.y, dir.x)
        elevation = clamp(asin(clamp(dir.z, -1, 1)), -steepest, steepest)
    }
    /// Where the player wants to go; a gunner, where the gun points.
    private(set) var pointing: Vec3 {
        get { Vec3(cos(azimuth) * cos(elevation), sin(azimuth) * cos(elevation), sin(elevation)) }
        set { aim(at: newValue) }
    }
    /// Looks where the aircraft is going; a gunner, at what comes from behind.
    private func face(_ p: Plane) {
        aim(at: world.post != nil ? p.fwd.with(z: 0.15).unit : world.gunner ? (-p.fwd).with(z: 0.12).unit : p.fwd)
        follower.face(pointing)
    }

    private func act() {
        defer { wanted = (false, false, false) }
        if killcam.active { return }
        if wanted.view { inCockpit.toggle() }
        if wanted.target { locked = nextTarget() }
        if wanted.missile { world.fireMissile(locked) }
    }
    /// The enemy nearest to where the player looks, then the next ones.
    private func nextTarget() -> Plane? {
        let me = world.player!, look = camera.forward
        let list = world.planes.compactMap { p -> (Plane, Float)? in
            if p.side == BLUE || !p.alive { return nil }
            let v = p.pos - me.pos, d = v.len
            return world.seen(p, d) ? (p, d * (2.2 - dot(v, look) / max(d, 1))) : nil
        }.sorted { $0.1 < $1.1 }
        if list.isEmpty { return nil }
        return list[((list.firstIndex { $0.0 === locked } ?? -1) + 1) % list.count].0
    }

    private func fly(_ dt: Float, _ i: PlayerInput) {
        let w = world, me = w.player!
        if !me.alive { return }
        let stickX = clamp(i.roll, -1, 1), stickY = clamp(i.pitch, -1, 1)
        /// The stick moves the aim over the sky.
        func steerAim() {
            azimuth -= stickX * Game.TURNING * dt / max(0.3, cos(elevation))
            elevation = clamp(elevation + stickY * Game.TURNING * dt, -steepest, steepest)
        }
        if w.gunner {
            // The pilot flies.
            if !killcam.active { steerAim(); lean(dt) }
            w.turretAim = pointing
            w.trigger = i.fire && !me.jammed && !killcam.active
            w.heavy = i.fire && !killcam.active
            return
        }
        if killcam.active {
            // By itself: level, over whatever is ahead.
            let way = me.fwd.flat.unit
            var g: Float = 0
            for d: Float in [120, 300, 600] { g = max(g, w.ground(me.pos.x + way.x * d, me.pos.y + way.y * d) ?? 0) }
            let to = w.confine(me, way.with(z: clamp((g + 90 - me.pos.z) / 200, 0, me.real ? 0.4 : 0.9)).unit)
            if me.real { me.raw = false; steer(me, to, 0.8, 2) } else { me.aim = to }
            me.boosting = false
            me.controls.fire = false
            me.controls.throttle = 0.85
            return
        }
        let edge = w.nearEdge(me)
        if me.real {
            // Boost opens the throttle, and once it is fully open gives emergency power for as long as there is some.
            me.controls.throttle = clamp(me.controls.throttle + (i.boost ? 1 : i.brake ? -1 : 0) * dt * 0.8, 0, 1)
            me.boosting = i.boost && me.controls.throttle >= 1 && me.boost > (me.boosting ? 0 : 0.1)
            me.controls.fire = i.fire
            me.raw = edge <= 0.6
            if edge > 0.6 {
                steer(me, w.confine(me, me.fwd), 1, 3)
                aim(at: me.fwd)
                return
            }
        } else {
            // A spent boost needs a moment before it works again.
            me.boosting = i.boost && me.boost > (me.boosting ? 0 : 0.15)
            me.controls.throttle = i.brake ? 0.1 : 0.85
            me.controls.fire = i.fire && !me.jammed
            if i.assisted {
                steerAim()
                lean(dt)
                // Never too far from the nose, or "behind" would flip from side to side.
                let to = pointing, wanted = Game.SLACK + (Game.LEASH - Game.SLACK) * clamp(i.lead, 0, 1)
                // Longer at once, shorter smoothly: the picture follows the aim.
                leash = wanted > leash ? wanted : leash + (wanted - leash) * ease(dt, 14)
                if angle(to, me.fwd) > leash {
                    let axis = cross(me.fwd, to)
                    pointing = rotate(me.fwd, about: length_squared(axis) < 1e-8 ? UP : axis.unit, by: leash)
                }
                let way = w.confine(me, pointing)
                me.aim = way
                if edge > 0.7 { aim(at: way) } // the view turns back too
                return
            }
            // With the stick, the edge takes over.
            me.aim = edge > 0.6 ? w.confine(me, me.fwd) : nil
            if me.aim != nil { return aim(at: me.fwd) }
        }
        me.controls.pitch = stickY
        me.controls.roll = stickX
        me.controls.yaw = clamp(i.yaw, -1, 1)
        // Wings level by itself.
        if stickX == 0 && stickY == 0 && abs(me.left.z) < 0.5 && me.up.z > 0 { me.controls.roll = clamp(-me.left.z * 1.5, -0.5, 0.5) }
        aim(at: me.fwd)
    }
    /// Near the spot to aim at, the aim leans towards it.
    private func lean(_ dt: Float) {
        let w = world, me = w.player!
        if !aimHelp || w.real { return }
        let now = pointing
        var best = Game.MAGNET, to = now
        for p in w.planes where p.alive && p.side == RED && distance_squared(p.pos, me.pos) <= (w.post != nil ? 3000 * 3000 : 650 * 650) {
            let dir = (leading(p) - me.pos).unit, off = angle(dir, now)
            if off < best { best = off; to = dir }
        }
        if best < Game.MAGNET { pointing = (now + (to - now) * ease(dt, 3.5 * (1 - best / Game.MAGNET))).unit }
    }
    /// Where to aim to hit an aircraft.
    private func leading(_ p: Plane) -> Vec3 {
        if world.gunner { return world.turretLead(p) }
        return leadPoint(world.player, world.aimPoint(p), p.vel, world.player.spec.guns.first?.speed ?? 800)
    }

    // ---- What there is to see ----

    /// How far the picture is between the last two steps, 0..1.
    private var blend: Float { clamp(backlog / Game.STEP, 0, 1) }
    private func pose(_ p: Plane) -> (Vec3, Quat) {
        let k = blend
        return (mix(p.wasPos, p.pos, t: k), simd_slerp(p.wasQuat, p.quat, k))
    }

    private func place(_ dt: Float, _ input: PlayerInput) {
        if killcam.active { camera = killcam.place(blend, world.ground); return }
        let me = world.player!, (pos, q) = pose(me), aside = input.look != .zero && me.alive
        var look = me.alive ? pointing : me.fwd
        if aside {
            let x = input.look.x, y = clamp(input.look.y, -1.5, 1.5)
            look = q.act(Vec3(cos(y) * cos(x), -cos(y) * sin(x), sin(y)))
        }
        if let post = world.post {
            // On their feet: no swaying, but for the guns.
            camera = CameraState(position: post.eye, orientation: looking(post.eye, along: look, up: UP), fov: 1.0)
            return
        }
        camera = follower.place(dt, me, at: pos, q, look: look, aside: aside, cockpit: inCockpit, gunner: world.gunner, dice: dice, world.ground)
    }

    private func show(_ out: inout Frame) {
        let w = world, me = w.player!, k = blend
        out.camera = camera
        out.conditions = conditions
        out.conditions.flash = lightning.flash
        out.conditions.strike = lightning.strike
        out.fence = w.rules.radius
        out.puffs = w.effects.puffs

        out.planes.reserveCapacity(w.planes.count + 8)
        for p in w.planes where p.state != .gone && !p.fixed {
            let (pos, q) = pose(p), c = p.controls
            var o = PlaneInstance(id: p.id, plane: p.spec.id, side: p.side, paint: p.paint, position: pos, orientation: q, velocity: p.vel)
            o.throttle = p.alive && p.power > 0 ? c.throttle : 0
            o.pitch = c.pitch; o.roll = c.roll; o.yaw = c.yaw
            o.boosting = p.boosting
            o.damage = p.alive ? clamp(p.damage, 0, 0.99) : 1
            o.missing = p.harm.lost
            o.hits = p.harm.hits
            if let b = p.boss {
                for part in b.vital where part.hp <= 0 { if part.kind == .cell { o.burntCells.insert(part.i) } else { o.deadEngines.insert(part.i) } }
            } else { for (i, h) in p.harm.engines.enumerated() where h <= 0 { o.deadEngines.insert(i) } }
            if p === me {
                o.isPlayer = true
                // A new aircraft blinks for as long as nothing can hit it.
                o.hidden = !killcam.active && ((inCockpit && p.alive && !w.gunner) || (w.time < w.safeUntil && !w.shielded && Int(w.time * 8) % 2 == 1))
            }
            out.planes.append(o)
        }
        // Of a section, `position` is the middle, round which it tumbles; the orientation is still that of the aircraft's body.
        for d in w.debris.pieces {
            switch d.what {
            case .section(let id, let part, let paint, let owner): out.bodies.append(BodyInstance(kind: .section(id, part, paint), position: d.at, orientation: d.turned, owner: owner))
            case .hull(var hull):
                hull.position = d.at; hull.orientation = d.turned; hull.velocity = d.vel
                out.planes.append(hull)
            }
        }
        for m in w.missilesInAir.list { out.bodies.append(BodyInstance(kind: .missile, position: mix(m.was, m.pos, t: k), orientation: turn(from: [1, 0, 0], to: m.dir))) }
        for b in w.bombs { out.bodies.append(BodyInstance(kind: .bomb, position: mix(b.was, b.pos, t: k), orientation: turn(from: [1, 0, 0], to: b.vel.unit))) }
        for b in w.bullets where b.tracer && b.life > 0 { out.tracers.append(TracerInstance(position: mix(b.prev, b.pos, t: k), velocity: b.vel, side: b.by.side, alpha: min(1, b.life / 0.45))) }
        if w.post != nil && me.alive && !killcam.active { out.bodies.append(BodyInstance(kind: .mount, position: camera.position, orientation: me.quat)) }
        out.blasts = w.blasts
        w.blasts.removeAll(keepingCapacity: true)
        showGround(&out)
        instruments(&out.hud)
    }

    private func showGround(_ out: inout Frame) {
        let w = world, s = w.time
        let owner = w.rules.strike != nil ? RED : BLUE
        for a in w.assets {
            let kind: GroundInstance.Kind
            var at = a.pos
            switch w.rules.assets {
            case .ships:
                kind = .ship
                at.z += sin(s * 0.7 + a.heading * 20) * 0.25 - min(26, a.gone * 0.8)
            case .camp: kind = .camp
            case .airfield: kind = .airfield
            case .station: kind = .station
            // Once lost, the middle of it is gone: bays of 7 m.
            case .bridges: kind = .bridge(length: a.half.x * 2, gaps: a.hp > 0 ? [] : (-3...4).map { Float($0) * 7 })
            case .suspension: kind = .suspension(broken: a.hp <= 0)
            case .yards, .none: continue // the buildings of the city itself
            }
            out.ground.append(GroundInstance(id: a.id, kind: kind, side: owner, position: at, heading: a.heading, damage: 1 - a.hp / 100))
        }
        if let post = w.post {
            out.ground.append(GroundInstance(id: 1_200_000, kind: .platform, side: BLUE, position: post.eye - UP * 1.65, heading: 0))
            for (i, g) in post.guns.enumerated() {
                var one = GroundInstance(id: 1_200_001 + i, kind: .battery, side: BLUE, position: g.at, heading: .pi / 4 + Float(i) * .pi / 2, aim: Post.aim(of: g))
                one.kick = g.kick * g.kick
                out.ground.append(one)
            }
        }
        for q in w.targets {
            var at = q.pos
            if q.kind == .boat { at.z += q.hp > 0 ? sin(s + q.heading * 5) * 0.15 : -min(9, q.burnt * 0.35) }
            out.ground.append(GroundInstance(id: q.id, kind: q.kind == .truck ? .truck : q.kind == .gun ? .gun : .boat, side: q.side, position: at, heading: q.heading, damage: q.hp <= 0 ? 1 : 0.99 * (1 - q.hp / q.most)))
        }
        for (i, p) in w.parked.enumerated() { out.ground.append(GroundInstance(id: 1_000_000 + i, kind: .parked(choice.plane), side: BLUE, position: [p.at.x, p.at.y, w.ground(p.at.x, p.at.y) ?? 0], heading: p.heading)) }
        if let lamps = w.lights?.lamps { for (i, l) in lamps.enumerated() { out.ground.append(GroundInstance(id: 1_100_000 + i, kind: .searchlight, side: BLUE, position: l.at - UP * 2, heading: atan2(l.dir.y, l.dir.x), aim: l.dir)) } }
    }

    private func instruments(_ h: inout HUDState) {
        let w = world, me = w.player!, d = me.harm!
        h.cinema = killcam.active || choosing
        h.speed = me.speed * 3.6
        h.altitude = me.pos.z
        h.clearance = me.pos.z - (w.ground(me.pos.x, me.pos.y) ?? 0)
        h.heading = (450 - atan2(me.fwd.y, me.fwd.x) * 180 / .pi).truncatingRemainder(dividingBy: 360)
        h.load = me.load
        h.health = me.alive ? 1 - me.damage : 0
        h.boost = me.boost; h.heat = me.heat; h.jammed = me.jammed
        if w.post != nil { h.battery = w.shellReady; h.health = me.alive ? clamp(me.hp / me.spec.hp, 0, 1) : 0 }
        h.stalling = me.stalling && me.alive; h.strain = me.real ? me.strain : 0; h.ice = w.ice
        if me.real && !w.gunner { h.ammo = max(0, me.ammo) * me.spec.guns.count }
        if w.guided { h.missiles = w.missiles } else if w.magazine > 0 { h.bombs = w.missiles }
        h.parts = ["wingL": d.wingL, "wingR": d.wingR, "tail": d.tail, "cockpit": d.cockpit, "tank": d.tank]
        for (i, e) in d.engines.enumerated() { h.parts["engine\(i)"] = e }
        h.onFire = d.fire > 0
        h.score = w.score; h.combo = Float(w.combo); h.lives = max(0, w.lives); h.kills = w.playerKills
        // Quick fights have no waves: the instruments show both teams instead.
        h.wave = w.quick ? 0 : w.wave; h.waves = w.waves
        h.enemies = w.enemiesLeft; h.friends = w.allies
        h.assets = w.assets.map { HUDState.Bar(name: t($0.name), value: $0.hp / 100) }
        if w.rules.road != nil { h.assets.append(HUDState.Bar(name: "\(t("Lorry")) ×\(w.lorries)", value: clamp(1 - Float(w.leaked) / Float((w.rules.leak ?? 0) + 1), 0, 1))) }
        if let b = w.flyingBosses.first { h.boss = HUDState.Bar(name: b.plane.spec.nick, value: b.left) }
        w.popups.removeAll { w.time - $0.at > 1.8 }
        h.popups = w.popups.map { HUDState.Popup(id: $0.id, text: $0.text, age: w.time - $0.at) }
        feed.removeAll { $0.until <= clock }
        h.feed = feed.map(\.text)
        if let b = banner, b.until > clock { h.banner = b.text } else if !killcam.active && !choosing && w.outcome == .running { h.banner = warnings.first }
        if !choosing && !killcam.active { h.radio = radio.caption }
        if me.alive { sights(&h, me) }
        markers(&h, me)
    }
    private func sights(_ h: inout HUDState, _ me: Plane) {
        let w = world, pos = pose(me)
        h.sight = pos.0 + (w.gunner ? w.turretAim : pos.1.act([1, 0, 0])) * 600
        if w.guided && w.missiles > 0 { h.lock = w.groundLock.map { $0.pos + UP * 5 } ?? w.lock.map(w.aimPoint) }
        // Where a bomb dropped now would land.
        if w.rules.bombs != nil, w.missiles > 0, me.vel.z < 5, let g = w.ground(me.pos.x, me.pos.y), me.pos.z - g < 1200 {
            var at = me.pos + me.vel * w.fallTime(me, g)
            at.z = w.ground(at.x, at.y) ?? g
            h.bombSight = at
        }
    }
    private func markers(_ h: inout HUDState, _ me: Plane) {
        let w = world
        var closest: (p: Plane, d: Float)?
        h.markers.reserveCapacity(w.planes.count + 8)
        for p in w.planes where p !== me && p.alive {
            let foe = p.side == RED, d = distance(me.pos, p.pos)
            // Bad weather hides them; bombers are reported from the ground.
            if d > (foe ? 12000 : 6000) || !w.seen(p, d) { continue }
            let kind: HUDState.Marker.Kind = !foe ? (w.isBomber(p) ? .wingman : .friend) : p.boss != nil ? .boss : w.isBomber(p) ? .bomber : .foe
            var m = HUDState.Marker(id: p.id, kind: kind, position: pose(p).0)
            m.locked = p === locked
            m.label = p.spec.nick
            m.health = p.boss?.left ?? 1 - p.damage
            h.markers.append(m)
            if foe && d < 650 && (m.locked || locked == nil) && d < closest?.d ?? .infinity { closest = (p, d) }
        }
        if me.alive, let c = closest { h.lead = leading(c.p) }
        for a in w.assets where a.hp > 0 {
            var m = HUDState.Marker(id: a.id, kind: w.rules.strike != nil ? .ground : .asset, position: a.pos + UP * 28)
            m.label = t(a.name)
            m.health = a.hp / 100
            h.markers.append(m)
        }
        for q in w.targets where q.hp > 0 && distance(me.pos, q.pos) < 4500 {
            var m = HUDState.Marker(id: q.id, kind: .ground, position: q.pos + UP * 5)
            m.health = q.hp / q.most
            h.markers.append(m)
        }
    }
}
