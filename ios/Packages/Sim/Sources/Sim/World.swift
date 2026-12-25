// The battle (combat/src/world.ts and arcade.ts): every aircraft, bullet, bomb and target on the ground, who hit whom, and who
// is winning. Here: what there is, the helpers for pilots, and one step. Waves, damage and shooting are in the other files.
import Core
import Foundation
import simd

/// The player's side; the other one is red.
let BLUE = Side.rep, RED = Side.nat

let SQUADRON = 5 // friends flying with the player
let FLIGHT = 6 // fighters per group in massive fights
/// Computer pilots stay in the outer fifth of the area no longer than this (s).
let LINGER: Float = 5
/// Quick fights: aircraft in the air at once; the rest arrive in flights as others fall, every so many seconds.
let AIRBORNE = 60, ARRIVALS: Float = 2.5
let LORRY: Float = 19 // m/s
let RELIEF: Float = 18 // s until a lost friend is replaced
let BREAK: Float = 5 // s between waves
let CHOICES = 3 // upgrades to choose from
let ICING: Float = 28 // s until the ice is as thick as it gets
let CLOUDS: Float = 420 // m below the ceiling where lightning strikes
let COMBO_TIME: Float = 10 // s to get the next kill
let COMBO_MAX = 5
/// Skill of the player's team in quick fights: the difficulty only changes the enemy's.
let FRIENDS: Float = 0.5
let REAL_EASE: Float = 0.3, REARM: Float = 40 // m, and s without ammunition
let EASE: Float = 1.6 // m, how much larger targets are for the player
let LOW: Float = 35, LOW_MAX: Float = 300 // m above the ground, points per wave
let MISSILES = 4, HEAVY = 8 // the heavy fighter carries more
let RELOAD: Float = 9 // s per missile
let FUEL: Float = 26 // s, rocket fighters
let LOCK_RANGE: Float = 1700, LOCK_CONE: Float = cos(16 * .pi / 180)

/// What happens in the battle that others have to know of.
enum Happening {
    case news(String)
    case announce(String, Float)
    case bounced, playerDown
    case struckByLightning(Vec3)
}

struct Bullet {
    var pos: Vec3, prev: Vec3, vel: Vec3
    var life: Float, damage: Float
    var by: Plane
    var tracer: Bool
    /// Seconds until it meets the ground, if worth knowing.
    var ground: Float
}
struct Bomb {
    var pos: Vec3, was: Vec3, vel: Vec3
    /// Blast radius, m.
    var size: Float
    var by: Plane
}

struct Settings {
    var plane: PlaneID, paint: Paint
    /// 0..1
    var skill: Float
    var realistic = false
    /// Quick fights: all the aircraft there are, how many of them are blue, super bosses and targets on the ground.
    var planes = 0, blue = 0, freeForAll = false, bosses: [PlaneID] = [], ground = 0
    /// Campaign: aircraft the squadron has left, those in the air included.
    var stock: Int?
    /// Campaign: the friends who fly, instead of anyone.
    var crew: [CrewMember]?
    var weather = WeatherRules(.sunny, .day)
}

final class World {
    enum Outcome { case running, won, lost }
    enum Cast { case player, striker, wingman, grunt, ace, bomber, boss }

    let battle: Battle, rules: ArcadeRules
    var choice: Settings
    let real: Bool, quick: Bool, freeForAll: Bool
    /// The player is the gunner of a bomber, and its pilot flies.
    let gunner: Bool
    /// Number of waves; nil in the endless mode.
    let waves: Int?
    /// Points multiplier of the chosen difficulty.
    let factor: Float
    let dice: Dice, effects: Effects
    private let land: Ground

    var planes: [Plane] = []
    var targets: [Target] = []
    let assets: [Asset]
    var bullets: [Bullet] = []
    var bombs: [Bomb] = []
    let missilesInAir: Missiles
    let debris: Debris
    var lights: Searchlights?
    /// Aircraft that didn't get into the air: two rows of them beside the airfield.
    private(set) var parked: [(at: Vec2, heading: Float)] = []
    var clouds: CloudMap
    var happenings: [Happening] = []
    var sounds: [SoundEvent] = []

    var player: Plane!
    var time: Float = 0
    var outcome = Outcome.running
    /// Why the game ended.
    var ending = ""
    var losses = (blue: 0, red: 0)
    var playerKills = 0, playerGround = 0
    /// How much larger targets are for the player's bullets (m).
    var hitEase: Float
    var wave = 0, lives = 3, score = 0
    /// Multiplier of the next kill.
    var combo = 1, bestCombo = 1, comboLeft: Float = 0
    struct Popup { var id: Int, text: String, at: Float }
    var popups: [Popup] = []
    private var popupID = 0
    /// Flying low enough to earn points.
    var low = false
    var lowPoints: Float = 0, lowTotal: Float = 0
    var missiles = 0, reload: Float = 0
    /// Whom a missile would chase, in the air or on the ground.
    var lock: Plane?, groundLock: Target?
    /// Super bosses brought down, and aircraft the player has lost.
    var felled: Set<PlaneID> = []
    var ownLosses = 0
    /// Quick fights: fighters that haven't arrived yet, and how many of each side fit in the air.
    struct Late { var plane: PlaneID, ace: Bool }
    var reserve: (blue: [Late], red: [Late]) = ([], []), room = (blue: 0, red: 0), nextArrival: Float = 0
    /// What has been chosen between waves, and what there is to choose from now.
    var loadout: Loadout
    var offer: [UpgradeInfo]?
    /// The aircraft whose fall ended the wave or the game, until someone takes note (kill camera).
    var finale: Plane?
    var lastDown: (p: Plane, at: Float)?
    /// While the camera is elsewhere nothing can happen to the player.
    var shielded = false
    var safeUntil: Float = 0
    /// Ice on the player's aircraft, 0..1, and how long it has been where lightning strikes.
    var ice: Float = 0, exposed: Float = 0
    var stock: Int?
    let crew: [CrewMember]?
    /// Whose aircraft is being made.
    var boarding: String?
    /// The player serves an anti-aircraft battery instead of flying.
    let post: Post?
    /// Bombs that have gone off since someone last looked, for the buildings.
    var blasts: [(at: Vec3, size: Float)] = []
    var fighting = false, pause: Float = 3, waveTime: Float = 0
    var raidSize: Float = 1
    var relief: Float = 0
    private var queueTimer: Float = 0
    /// Attacks: blue bombers on their way to the enemy's targets, and bombing runs of the blue side in this wave.
    var strikers: [Plane] = [], runs = 0
    /// Lorries that have got through.
    var leaked = 0
    /// Fighters in the air now, and at the start.
    var standing = (blue: 0, red: 0), started = (blue: 0, red: 0)
    /// While two aircraft are colliding, for the news.
    var rammed = false
    var pendingDrops: [(at: Float, plane: Plane, size: Float?)] = []
    var shots = 0
    /// Where the gunner looks and whether they fire.
    var turretAim = Vec3(-1, 0, 0), trigger = false, heavy = false, turretTimer: Float = 0
    /// Rounds the player has fired in this step: for the sound.
    private var flakTimers: [Float], flak: [(side: Side, at: Vec2)]
    private var snapTimer: Float = 0
    /// The first ones are for what is defended.
    var nextID = 10
    var names: [String] = [], named = (blue: 0, red: 0)

    /// Those flying when the step began, by side. In a free for all both lists hold everyone.
    private(set) var air: (blue: [Plane], red: [Plane]) = ([], [])
    let nearBlue = Near(), nearRed = Near()
    /// Everyone within 150 m; filled at the start of each step.
    let close = Near(cell: 160, reach: 150)

    init(_ battle: Battle, _ choice: Settings, _ ground: Ground, _ dice: Dice) {
        self.battle = battle; self.choice = choice; self.dice = dice; land = ground
        real = choice.realistic
        var rules = battle.arcade
        if real { rules.gunsOnly = true }
        self.rules = rules
        quick = rules.mode == .quick
        gunner = choice.plane == .sb2
        freeForAll = quick && choice.freeForAll
        waves = quick ? 1 : rules.mode == .endless ? nil : (rules.waves ?? MISSION).count
        factor = choice.skill < 0.35 ? 1 : choice.skill < 0.7 ? 1.5 : 2
        hitEase = real ? REAL_EASE : EASE
        effects = Effects(dice) { [unowned ground] in ground.height($0, $1) }
        missilesInAir = Missiles(effects, dice)
        debris = Debris(effects, dice)
        assets = Asset.make(rules)
        clouds = CloudMap(base: rules.level + 0.5 * (rules.ceiling - rules.level), cover: choice.weather.clouds)
        if let seed = rules.seed {
            var text = TextDice("\(seed) upgrades")
            loadout = Loadout { text.next() }
        } else { loadout = Loadout { Double(dice()) } }
        stock = choice.stock
        crew = choice.crew
        let puffs = effects
        post = rules.post.map { Post($0, puffs) { [unowned ground] in ground.height($0, $1) } }
        if let stock { lives = min(lives, stock) }
        if quick { pause = 0.4 }
        if post != nil { lives = BATTERY }
        flak = battle.guns
        flakTimers = flak.map { _ in dice() * 2 }
        if let row = rules.parked {
            for i in 0..<8 {
                let k = Float(i >> 1) * choice.plane.spec.span * 1.5, side: Float = i % 2 == 1 ? 1 : -1, along = row.z
                parked.append(([row.x + cos(along) * k - sin(along) * side * 9, row.y + sin(along) * k + cos(along) * side * 9], along + side * .pi / 2 + sin(Float(i) * 5) * 0.08))
            }
        }
        light()
        takeOver(newPlayer())
    }
    /// Searchlights, for as long as it is dark.
    private func light() {
        if !dark { lights = nil } else if lights == nil && rules.strike == nil && !freeForAll {
            lights = Searchlights(rules.lights ?? (0..<5).map { rules.at + Vec2(cos(Float($0) * 1.257), sin(Float($0) * 1.257)) * 800 }, dice)
        }
    }
    /// Aircraft know each other: without this none of them would ever be freed.
    deinit { for p in planes { forget(p) } }

    // ---- Helpers for pilots and instruments ----

    @inline(__always) func ground(_ x: Float, _ y: Float) -> Float? { land.height(x, y) }
    func above(_ x: Float, _ y: Float, _ height: Float) -> Float { (ground(x, y) ?? rules.level - 250) + height }
    /// Enemies of a side that were flying when the step began. In a free for all, whoever asks is among them.
    func enemies(of side: Side) -> [Plane] { side == BLUE ? air.red : air.blue }
    func friends(of side: Side) -> [Plane] { side == BLUE ? air.blue : air.red }
    func isBomber(_ p: Plane) -> Bool { p.pilot.orders.role == .bomber }
    func target(of p: Plane) -> Plane? { p.pilot.target }

    /// A friend between the guns and `reach` metres ahead.
    func friendInLine(_ p: Plane, _ reach: Float) -> Bool {
        if freeForAll { return false }
        for f in friends(of: p.side) where f !== p && f.alive {
            let v = f.pos - p.pos
            if length_squared(v) > (reach + 8) * (reach + 8) { continue }
            let along = dot(v, p.fwd)
            if along > 5 && along < reach && (v - p.fwd * along).len < 8 { return true }
        }
        return false
    }
    /// Seconds a bomb dropped now would take to fall to height z.
    func fallTime(_ p: Plane, _ z: Float) -> Float {
        let h = max(1, p.pos.z - z)
        return (p.vel.z + (p.vel.z * p.vel.z + 2 * G * h).squareRoot()) / G
    }
    func bombWouldHit(_ p: Plane, _ at: Vec3, _ tolerance: Float) -> Bool { (p.pos + p.vel * fallTime(p, at.z) - at).flatLen < tolerance }

    var safe: Bool { shielded || time < safeUntil }
    var enemiesLeft: Int { planes.reduce(0) { $0 + ($1.side == RED && $1.alive ? 1 : 0) } + reserve.red.count }
    var allies: Int { friendsFlying + reserve.blue.count + (player.alive ? 1 : 0) }
    var friendsFlying: Int { planes.reduce(0) { $0 + ($1.side == BLUE && $1 !== player && $1.alive && !isBomber($1) ? 1 : 0) } }
    /// Free for all: the player's place by aircraft shot down, from 1.
    var place: Int { 1 + planes.reduce(0) { $0 + ($1.side == RED && $1.boss == nil && $1.kills > playerKills ? 1 : 0) } }
    /// Those still flying, the closest to the player first.
    var flyingBosses: [Boss] {
        let list = planes.compactMap { $0.alive ? $0.boss : nil }, at = player.pos
        return list.count < 2 ? list : list.sorted { distance_squared($0.plane.pos, at) < distance_squared($1.plane.pos, at) }
    }
    /// Dive bombers on their way down.
    var divers: Bool { planes.contains { $0.alive && $0.pilot.diving } }
    /// Where to aim at an aircraft: on a boss, the working part closest to the player's line of sight.
    func aimPoint(_ p: Plane) -> Vec3 {
        if let b = p.boss, let me = player, let part = b.facing(me.pos, me.fwd, vital: false) { return b.place(part) }
        return p.pos
    }
    /// Missiles the player's aircraft carries.
    var magazine: Int {
        if gunner { return 0 }
        return rules.bombs ?? (rules.gunsOnly == true ? 0 : ownRack + loadout.mods.rack)
    }
    /// It carries missiles, not bombs.
    var guided: Bool { magazine > 0 && rules.bombs == nil }
    private var ownRack: Int { choice.plane == .mosquito || choice.plane == .f4u ? HEAVY : MISSILES }
    var reloadTime: Float { RELOAD * Float(MISSILES) / Float(ownRack) * loadout.mods.reload }

    // ---- The area ----

    /// 0 = well inside, 1 = at the edge or the ceiling.
    func nearEdge(_ p: Plane) -> Float {
        max(smoothstep(p.pos.flatLen, rules.radius * 0.86, rules.radius), smoothstep(p.pos.z, rules.ceiling - 180, rules.ceiling))
    }
    /// Bends a direction so that the aircraft stays inside.
    func confine(_ p: Plane, _ to: Vec3) -> Vec3 {
        var dir = to
        let r = p.pos.flatLen, k = smoothstep(r, rules.radius * 0.86, rules.radius)
        if k > 0 {
            let out = p.pos.flat / r, away = dot(dir, out), most = 1 - 1.5 * k // from "any way" to "at least half inwards"
            if away > most {
                dir += out * (most - away)
                if dir.flatLen < 0.3 {
                    let round = Vec3(-out.y, out.x, 0)
                    dir += round * (dot(p.fwd, round) >= 0 ? 0.6 : -0.6)
                }
            }
        }
        let h = smoothstep(p.pos.z, rules.ceiling - 180, rules.ceiling)
        if h > 0 { dir.z = min(dir.z, 0.8 - 1.05 * h) }
        return dir.unit
    }
    /// Keeps computer pilots inside the area, and out of each other's way.
    func keepIn(_ p: Plane) {
        dodge(p)
        if p.boss != nil || p.pilot.orders.attack == .boss {
            if nearEdge(p) >= 0.35 { p.pilot.comeBack() }
            p.aim = confine(p, p.aim ?? p.fwd)
            return
        }
        if isBomber(p) || p.pilot.orders.leaving { return }
        // Well back inside before anything else: only turning away from the edge, whoever flees or chases there
        // would follow it for ever.
        let radius = rules.radius, r = p.pos.flatLen / radius
        if r < 0.8 { p.outerSince = nil } else if p.outerSince == nil { p.outerSince = time }
        // The turn takes seconds: from where they are going to be.
        let soon = (p.pos + p.vel * 2.5).flatLen / radius
        if soon > 0.93 || nearEdge(p) >= 0.2 || time - (p.outerSince ?? time) > LINGER { p.goingBack = true }
        else if r < 0.7 && soon < 0.75 && p.pos.z < rules.ceiling - 220 { p.goingBack = false }
        if !p.goingBack { return }
        // Towards the player, where the fight is, unless that is by the edge too.
        let middle = player.alive && !quick ? player.pos.flat.limited(radius * 0.5) : .zero
        // At a gentle slope, or they would crawl uphill; steeper only over the ground ahead.
        let way = (middle - p.pos).flat.unit.with(z: max(clamp((rules.level - p.pos.z) / 700, -0.35, 0.3), p.pilot.slope)).unit
        steer(p, confine(p, way), 1, 3)
        p.controls.fire = false
    }

    // ---- Who goes for whom ----

    private var tough: Float { quick ? clamp((choice.skill - 0.5) / 0.35, 0, 1) : 0 }
    /// Share of the damage the player takes; grows in the endless mode.
    var toll: Float { loadout.mods.armour * (real ? 1 : rules.mode == .endless ? min(1, 0.42 + 0.03 * Float(wave)) : 0.45 + 0.25 * tough) }
    var attackers: Int { quick ? 2 + Int((choice.skill * 3 + 3 * tough).rounded()) : min(5, 1 + (wave + 1) / 2) }
    /// How far a bullet strays from the player, for a metre of distance.
    var aimAtPlayer: Float { 0.085 - 0.04 * choice.skill - 0.02 * tough }

    /// How attractive a target is (lower = more). The fight is around the player: many enemies go for them, and friends for whoever is close to them.
    func worth(_ p: Plane, _ e: Plane, others: Float) -> Float {
        let me = player!, isMe = e === me, d = distance(p.pos, e.pos)
        // No more than a few on the same one, or the larger team would sweep the other away; the rest wait nearby.
        if quick && !freeForAll && !isMe && others >= 2 { return .infinity }
        // Nobody is chased along the edge, except the player.
        let others = isMe ? others : others + 4 * nearEdge(e)
        if quick {
            // Whoever is in front rather than on the tail: pilots being chased still get to shoot, often at someone who is after a friend.
            let ahead = dot(e.pos - p.pos, p.fwd) / max(d, 1)
            return (d + 150) * (1.5 - ahead) * (isMe ? 0.85 : 1) + others * (freeForAll ? 250 : 350) + (isMe && others >= Float(attackers) ? 5000 : 0)
        }
        if p.side == RED { return isMe ? d * 0.6 + others * 150 : (d + others * 350) * (isBomber(e) ? 0.45 : 1) }
        return (d * 0.5 + distance(e.pos, me.pos) * 0.8 + others * 500) * (isBomber(e) ? 0.6 : 1)
    }
    /// The closest ones attack; the others cross in front of the player's guns meanwhile.
    private func queueUp(_ dt: Float) {
        queueTimer -= dt
        if queueTimer > 0 { return }
        queueTimer = 1
        let me = player!
        var after: [(p: Plane, rate: Float)] = [], turns = 0
        for p in planes {
            p.queued = false
            if p.side == RED && p.alive && p.spec.id != .me163 && !isBomber(p) && target(of: p) === me {
                if let until = p.turnUntil, until >= time { turns += 1; continue }
                // The next ones: close, and with the nose towards the player.
                let v = me.pos - p.pos
                after.append((p, v.len * (1.6 - dot(v.unit, p.fwd))))
            }
            p.turnUntil = nil
        }
        for (p, _) in after.sorted(by: { $0.rate < $1.rate }) {
            if turns < attackers { p.turnUntil = time + 9; turns += 1 } else { p.queued = true }
        }
    }
    /// Where a pilot who has to wait for a turn to attack should fly, or nil.
    func waitingPlace(_ p: Plane) -> Vec3? {
        let me = player!
        if !me.alive || freeForAll || !p.queued { return nil }
        let id = Float(p.id), t = time * 0.45 + id * 2.4
        var at = me.pos + me.fwd * (420 + Float(p.id % 5) * 110) + me.left * (sin(t) * 380)
        if post != nil { at += me.fwd * 500; at.z = max(at.z, me.pos.z + 220) }
        at.z += sin(t * 0.7 + id) * 130 + 30
        return at
    }
    /// Only a few enemies shoot at the player at a time, more in later waves.
    func mayFire(_ p: Plane) -> Bool {
        let prey = target(of: p)
        if let prey, distance_squared(prey.pos, p.pos) > 110 * 110, clouds.between(p.pos, prey.pos) { return false }
        if p.side != RED || prey !== player { return true }
        if (p.shootUntil ?? -1) < time {
            var n = 0
            for q in planes where q.alive { if let until = q.shootUntil, until >= time { n += 1 } }
            if n >= attackers { return false }
        }
        p.shootUntil = time + 1.5
        return true
    }

    // ---- Weather ----

    /// An effect of the weather on the player (1 = none), with what the all-weather kit leaves of it.
    func softened(_ k: Float) -> Float { 1 + (k - 1) * (1 - loadout.mods.proof) }
    /// How far the player can make out aircraft, m.
    var sight: Float { choice.weather.sight * (1 + loadout.mods.proof) }
    var dark: Bool { choice.weather.day < 0.3 }
    /// The player knows where it is. Bombers are reported from the ground; at night they have to be close or in a searchlight.
    func seen(_ p: Plane, _ d: Float) -> Bool {
        if p.side == BLUE || lights?.lit.contains(p.id) == true { return true }
        // Behind or inside a cloud, unless it is very close.
        if d < sight && !(d > 160 && clouds.between(player.pos, p.pos)) { return true }
        return isBomber(p) && (!dark || d < sight * 1.7)
    }
    /// Flying where lightning strikes.
    var inDanger: Bool { choice.weather.lightning > 0.5 && player.alive && player.pos.z > rules.ceiling - CLOUDS }
    /// Gusts for everyone alike, ice and lightning.
    private func suffer(_ dt: Float) {
        let w = choice.weather, me = player!, left = 1 - loadout.mods.proof, s = time
        for p in planes where p.alive {
            let k = p.airship ? 0 : w.gust * (p === me ? left : 1) * min(1, 12 / p.spec.span), i = Float(p.id) * 7.3
            if k > 0 {
                // Slow waves with short jolts on top.
                let jolt = 0.6 + 0.4 * sin(s * 0.7 + i) + (sin(s * 1.9 + i * 2) > 0.8 ? 0.8 : 0)
                p.gust = Vec3(0.8 * (sin(s * 2.3 + i) + 0.5 * sin(s * 5.1 + i)), 0.13 * (sin(s * 3.1 + i * 3) + 0.6 * sin(s * 7.3 + i)), 0.1 * sin(s * 2.7 + i * 5)) * (k * jolt)
            } else { p.gust = .zero }
            if p !== me && !p.airship { p.agility *= 1 - 0.1 * w.ice }
        }
        if !me.alive { return }
        ice = clamp(ice + (me.boosting ? -dt / 2.5 : w.ice > 0.5 ? dt / ICING * w.ice * left : -dt / 12), 0, 1)
        me.power *= 1 - 0.18 * ice
        me.agility *= 1 - 0.28 * ice
        exposed = inDanger && fighting && !safe ? exposed + dt : 0
        if exposed < 2 || dice() > dt * 0.22 { return }
        exposed = 0
        happenings.append(.struckByLightning(me.pos))
        effects.spark(me.pos, me.vel)
        sound(.struck, me.pos)
        announce(t("Struck by lightning"), 2)
        if !real { me.heat = 1; me.jammed = true }
        wound(me, 24 * loadout.mods.armour, nil)
    }

    // ---- One step ----

    func sound(_ kind: SoundKind, _ at: Vec3) { sounds.append(SoundEvent(kind, at: at)) }
    func announce(_ text: String, _ seconds: Float) { happenings.append(.announce(text, seconds)) }
    func news(_ text: String) { happenings.append(.news(text)) }

    /// Who is flying, and how many are after each. Pilots keep the count as they change target.
    private func countChasers() {
        air.blue.removeAll(keepingCapacity: true)
        air.red.removeAll(keepingCapacity: true)
        for p in planes {
            p.chasers = 0
            if !p.alive { continue }
            if p.side == BLUE || freeForAll { air.blue.append(p) }
            if p.side == RED || freeForAll { air.red.append(p) }
        }
        for p in planes where p.alive { p.pilot.target?.chasers += 1 }
    }

    func step(_ dt: Float) {
        standing = (allies, enemiesLeft - planes.reduce(0) { $0 + ($1.alive && $1.boss != nil ? 1 : 0) })
        close.fill(planes.filter { $0.alive && !$0.airship })
        time += dt
        clouds.drift += Vec2(0.92, 0.39) * (choice.weather.wind * (1 + 0.35 * sin(time / 2.3) * choice.weather.gust) * dt)
        snapTimer -= dt
        if snapTimer <= 0 {
            // The ground sharpens as it loads.
            snapTimer = 1
            for q in targets where q.kind != .boat { if let z = ground(q.pos.x, q.pos.y) { q.pos.z = z } }
        }
        countChasers()
        for p in planes {
            if p.state == .gone { continue }
            p.wasPos = p.pos; p.wasQuat = p.quat
            if p.alive && (p !== player || (gunner && post == nil)) { p.pilot.update(self, dt) }
            p.step(dt)
            guns(p, dt)
            wear(p, dt)
            checkGround(p)
            if p.alive && p.pos.z < 15 { effects.skim(p, dt) }
        }
        dropPending()
        shootFlak(dt)
        moveBullets(dt)
        hits()
        fallBombs(dt)
        for q in targets where q.hp <= 0 {
            q.burnt += dt
            if q.burnt < 150 { effects.trail(q.pos + UP * 1.5, [3, 1.5, 9], 1, burning: q.burnt < 60, q.kind == .boat ? 4 : 2.8, dt * 0.6) }
        }
        judge()

        leadBosses()
        workForces(dt)
        driveColumn(dt)
        light()
        lights?.step(dt, planes.filter { $0.side == RED && $0.alive }, bomber: isBomber, ground: ground)
        if fighting && quick { arrive() }
        suffer(dt)
        collide(dt)
        if real { strain(dt) }
        for hit in missilesInAir.step(dt, agility: loadout.mods.seeker, ground: ground) { struckByMissile(hit.prey, by: hit.by, at: hit.at) }
        debris.step(dt, ground)
        keepAssets(dt)
        if outcome != .running { return }
        if fighting { waveTime += dt }
        else if offer == nil {
            pause -= dt
            if pause <= 0 && player.alive { startWave() }
        }
        if combo > 1 {
            comboLeft -= dt
            if comboLeft <= 0 { combo = 1 }
        }
        for p in planes where p.alive {
            if p.pilot.orders.leaving && p.pos.flatLen > rules.radius * 1.05 { p.state = .gone }
            if !p.alive || !isBomber(p) { continue }
            if p.pilot.bombed {
                if p.pos.flatLen > rules.radius * 1.15 { p.state = .gone }
            } else if (p.prey?.hp ?? 0) <= 0, let next = assets.filter({ $0.hp > 0 }).min(by: { distance($0.pos, p.pos) < distance($1.pos, p.pos) }) {
                aim(p, at: next)
            }
        }
        let me = player!
        if !me.alive {
            if let post { serve(post, nil, dt) }
            low = false
            lock = nil; groundLock = nil
            return
        }
        queueUp(dt)
        if fighting && !quick && crew == nil {
            relief -= dt
            if relief <= 0 {
                relief = RELIEF * Float(SQUADRON) / Float(max(SQUADRON, squadron))
                if friendsFlying < flight {
                    let from = (me.pos - me.fwd * 350).limited(rules.radius * 0.9).with(z: min(me.pos.z + 60, rules.ceiling - 200))
                    send(.wingman, BLUE, friendly, 1, from, me.pos)
                }
            }
        }
        if post == nil { for p in planes where p.airship { touchHull(me, p) } }
        if !me.alive { return }
        tend(me, dt)
    }

    /// What only the player has: boost, heat, missiles, locks, and points for flying low and close.
    private func tend(_ me: Plane, _ dt: Float) {
        let mods = loadout.mods, cool = choice.weather.cool
        me.boost = clamp(me.boost + (me.boosting ? -dt / (real ? 40 : 3) / mods.boost : dt / (real ? 80 : 6)), 0, 1)
        let firing = gunner ? trigger : me.controls.fire && !real
        me.heat = clamp(me.heat + (firing ? dt / 4 * mods.heat / cool.squareRoot() : -dt / 1.6 * cool), 0, 1)
        if mods.regen > 0 && time - me.lastHitTime > 6 && me.hp < me.spec.hp {
            me.hp = min(me.spec.hp, me.hp + mods.regen * dt * me.spec.hp)
            me.harm.mend(mods.regen * dt)
        }
        if gunner { fireTurret(dt) }
        if me.heat >= 1 { me.jammed = true } else if me.heat < 0.25 { me.jammed = false }
        if missiles < magazine {
            reload += dt
            if reload >= reloadTime { reload = 0; missiles += 1 }
        }
        // The enemy closest to straight ahead; bombers first.
        var best = -Float.infinity
        lock = nil
        for p in planes where canLock(p) {
            let s = dot((aimPoint(p) - me.pos).unit, me.fwd) + (isBomber(p) ? 0.015 : 0)
            if s > best { best = s; lock = p }
        }
        // On the ground: with rockets the closest to the line of sight wins, otherwise aircraft come first.
        groundLock = nil
        var straight = lock == nil ? 0.965 : choice.plane == .f4u ? best : .infinity
        for q in targets where q.hp > 0 && q.side != BLUE {
            let v = q.pos - me.pos, d = v.len, s = dot(v, me.fwd) / max(d, 1)
            if d > 1300 || s < max(0.965, straight) { continue }
            straight = s
            groundLock = q
        }
        // Low flying, only while there is someone to fight.
        let g = ground(me.pos.x, me.pos.y)
        low = post == nil && fighting && g != nil && me.pos.z - g! < LOW && lowTotal < LOW_MAX
        if low {
            lowPoints += dt * 20
            lowTotal += dt * 20
            thrill(dt * 0.35)
        }
        if lowPoints >= 50 || (!low && lowPoints >= 10) {
            award(lowPoints, t("Low flying"))
            lowPoints = 0
        } else if !low { lowPoints = 0 }

        for p in planes where p.side == RED && p.alive {
            if distance_squared(p.pos, me.pos) > 24 * 24 || (p.vel - me.vel).len < 60 || time - p.passed < 4 { continue }
            p.passed = time
            award(50, t("Near miss"))
            thrill(0.35)
        }
    }
    /// Daredevils get boost and cool guns out of danger.
    private func thrill(_ k: Float) {
        let d = loadout.mods.daring
        player.boost = min(1, player.boost + k * d)
        player.heat = max(0, player.heat - k * d)
    }

    // ---- Score ----

    func award(_ points: Float, _ label: String) {
        let n = Int((points * factor / 10).rounded()) * 10
        if n <= 0 { return }
        score += n
        popupID += 1
        popups.append(Popup(id: popupID, text: "+\(n)  \(label)", at: time))
        if popups.count > 4 { popups.removeFirst() }
    }

    // ---- Guns on the ground ----

    /// The real anti-aircraft guns of the historical missions.
    private func shootFlak(_ dt: Float) {
        for i in flak.indices {
            flakTimers[i] -= dt
            if flakTimers[i] > 0 { continue }
            flakTimers[i] = 0.9 + dice() * 1.6
            let f = flak[i]
            guard let z = ground(f.at.x, f.at.y) else { continue }
            let from = Vec3(f.at.x, f.at.y, z)
            let inReach = planes.filter { $0.side != f.side && $0.alive && $0.pos.z > z + 120 && distance($0.pos, from) < 3800 }
            if inReach.isEmpty { continue }
            burst(dice.pick(inReach), lead: 0.3, stray: 110, reach: 24, damage: 14, over: 30)
        }
    }
    /// A shell bursts near where an aircraft is going to be.
    func burst(_ p: Plane, lead: Float, stray: Float, reach: Float, damage: Float, over: Float) {
        let at = p.pos + p.vel * lead + Vec3(dice.bell(), dice.bell(), dice.bell() * 0.7) * stray
        effects.flak(at)
        sound(.flak, at)
        let d = distance(at, p.pos)
        if d < reach { hurt(p, damage * (1 - d / over), nil) }
    }
}
