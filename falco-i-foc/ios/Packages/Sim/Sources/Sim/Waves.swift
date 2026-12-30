// Who comes, when and with what: aircraft for each role, waves, reinforcements, upgrades between waves, forces on the ground,
// and when the battle is over.
import Core
import Foundation
import simd

/// Tightest turn of the player's aircraft, g.
private let TURN: [PlaneID: Float] = [.i15: 15, .cr32: 14, .i16: 13, .bf109: 12.5, .spitfire: 14, .fw190: 13, .me262: 12.5, .mosquito: 10.5, .zero: 15, .yak3: 14.5, .bf109g: 13, .p51: 12.5, .p38: 11.5, .do335: 10.5, .f4u: 12.5, .ho229: 13.5, .hurricane: 14.4, .bf110: 10.8, .p47: 11.4, .he162: 12.8]
private let CALLSIGNS = (
    blue: ["Falcó", "Oreneta", "Voltor", "Xoriguer", "Milà", "Trencalòs", "Àliga", "Esparver", "Astor", "Mussol"],
    red: ["Brasa", "Guspira", "Foc", "Llamp", "Tro", "Espurna", "Roig", "Cendra", "Flama", "Caliu", "Fum", "Sutge", "Carbó", "Encenall", "Torxa", "Foguera", "Incendi", "Metxa", "Pólvora", "Cremall", "Teia", "Fornal"]
)
private let NOT_GUNNER: Set<String> = ["speed", "turn", "boost", "daring", "proof"]
/// Nor these at an anti-aircraft battery.
private let NOT_POST: Set<String> = ["regen", "leech", "wingman", "life"]
/// Upgrades that mean nothing with realistic flight.
private let ARCADE_ONLY: Set<String> = ["barrels", "sight", "daring"]
/// Carrier airships: s between launches, fighters at a time, and of each one in the air.
private let LAUNCH = (every: Float(14), together: 2, most: 6)

/// Damage per second of all its guns.
private func firepower(_ s: PlaneSpec) -> Float { s.guns.reduce(0) { $0 + $1.rate * $1.damage } }
/// How much the player's aircraft takes: 100 for an average one.
private func strength(_ id: PlaneID) -> Float { (100 * pow(id.spec.hp / 42, 0.35)).rounded() }

extension World {
    // ---- Aircraft ----

    /// Bosses, dive bombers and the bomber whose gunner is the player are pointed where they have to go.
    private func scripted(_ cast: Cast, _ id: PlaneID) -> Bool { cast == .boss || id == .ju87 || (cast == .player && gunner) }

    private func spec(_ cast: Cast, _ id: PlaneID) -> PlaneSpec {
        var s = id.spec
        let n = Float(wave), tougher: Float = rules.mode == .endless ? 1 + 0.05 * n + 0.0015 * n * n : 1 // upgrades add up too
        // Realistic: as they were. Those that follow a script, or are inventions, keep to the arcade rules.
        if real && !scripted(cast, id) { return cast == .player ? playerSpec : s }
        // Quick fights: the same for both teams.
        if quick && cast != .player && cast != .boss {
            // Large ones are easier to hit, and some have far more guns: evened out, or the types would decide the fight.
            let ace = cast == .ace, guns = pow(100 / firepower(s), 0.7)
            s.vmax = 115 + (s.vmax - 150) * 0.15 + (ace ? 5 : 0)
            s.gMax = ace ? 9 : 7.5
            s.rollRate = 3.6
            s.hp = (ace ? 100 : 80) * pow(s.span, 0.6) / pow(10.5, 0.6)
            for i in s.guns.indices { s.guns[i].damage *= guns }
            return s
        }
        switch cast {
        case .player: return playerSpec
        case .striker: s.vmax = s.vmax * 0.35 + 42; s.gMax = 2.2; s.hp *= 1.6
        case .wingman: s.vmax = s.vmax * 0.4 + 62; s.gMax = 9; s.rollRate = 4; s.hp = 80
        case .ace: s.vmax = s.vmax * 0.4 + 60; s.gMax = 9; s.rollRate = 4.2; s.hp = (30 + s.hp * 0.7) * tougher
        case .boss:
            s.hp *= quick ? 1.4 : tougher
            if s.hull != nil { s.vmax = 24 } else { s.vmax = id == .titan ? 72 : 58; s.gMax = id == .titan ? 1.3 : 0.9 }
        case .bomber: s.vmax = s.vmax * 0.35 + 42; s.gMax = id == .ju87 ? 5.5 : 2.2; s.hp *= tougher
        case .grunt:
            if id == .me163 { s.vmax = 205; s.gMax = 9; s.hp *= 0.8 * tougher } else { s.vmax = s.vmax * 0.4 + 48; s.gMax = 6; s.rollRate = 3; s.hp *= 0.75 * tougher }
        }
        return s
    }
    /// The player's aircraft with the upgrades.
    var playerSpec: PlaneSpec {
        var s = choice.plane.spec
        let m = loadout.mods
        if gunner { s.vmax = s.vmax * 0.35 + 42; s.gMax = 2.2; s.hp *= 2; return s }
        for i in s.guns.indices { s.guns[i].damage *= m.damage; s.guns[i].rate *= m.rate }
        if real {
            // Power goes with the cube of the speed.
            s.vmax *= m.speed; s.power *= m.speed * m.speed * m.speed; s.clMax *= m.turn
            return s
        }
        s.vmax = (s.vmax * 0.5 + 65) * m.speed
        s.gMax = (TURN[s.id] ?? 12) * m.turn
        s.rollRate = max(4.5, s.rollRate * 1.5)
        s.hp = strength(s.id)
        return s
    }

    /// Aircraft in threes, one group behind the other, the first at `from` on its way to `towards`.
    @discardableResult
    func send(_ cast: Cast, _ side: Side, _ id: PlaneID, _ count: Int, _ from: Vec3, _ towards: Vec3) -> [Plane] {
        let spec = spec(cast, id), bomber = cast == .bomber || cast == .boss || cast == .striker || (cast == .player && gunner)
        let script = scripted(cast, id), way = (towards - from).flat.unit, along = way == .zero ? Vec3(0, 1, 0) : way
        // Vics are formed towards the middle of the area, and only then turned to where they are going.
        let home = (-from).flat.unit, ahead = home == .zero ? along : home, aside = Vec3(-ahead.y, ahead.x, 0)
        let gap = spec.span * 2.4, skill = side == BLUE ? (quick ? FRIENDS : 0.55) : choice.skill
        if !quick { names = side == BLUE ? (crew != nil ? [boarding ?? CALLSIGNS.blue[0]] : CALLSIGNS.blue) : CALLSIGNS.red }
        var fresh: [Plane] = []
        for i in 0..<count {
            let paint: Paint = side == BLUE ? (cast == .player ? choice.paint : choice.paint == .own ? .mates : .blue) : .red
            let p = Plane(id: nextID, spec: spec, side: side, name: name(side), paint: paint, dice: dice)
            nextID += 1
            let vic = Float(i / 3), k = i % 3
            let slot = Vec3(-vic * gap * 2.2 - (k > 0 ? gap : 0), k == 1 ? gap : k == 2 ? -gap : 0, -vic * 12 + (k > 0 ? 3 : 0))
            var at = from + ahead * slot.x + aside * slot.y
            at.z = max(from.z + slot.z, above(at.x, at.y, 120))
            p.real = real && !script
            if p.real {
                // Real aircraft can't jump over a mountain that is suddenly there: they come in above what lies ahead.
                for d in stride(from: Float(300), through: 2700, by: 300) { at.z = max(at.z, min(rules.ceiling - 250, above(at.x + along.x * d, at.y + along.y * d, 130))) }
            }
            p.place(at, along: along, speed: spec.vmax * 0.85)
            p.harm = Damage(p, dice)
            p.pilot = Pilot(p, Orders(role: bomber ? .bomber : .intercept, goal: Vec3(rules.at.x, rules.at.y, 0), leader: fresh.first, slot: slot, altitude: from.z, skill: clamp(skill + (dice() - 0.5) * 0.25 + (i == 0 ? 0.1 : 0), 0.05, 1)), dice)
            p.ace = cast == .ace
            if id == .me163 { p.fuel = FUEL }
            if id == .ju87 { p.pilot.orders.attack = .dive }
            if cast == .boss {
                p.pilot.orders.attack = .boss
                p.boss = Boss(p)
            }
            planes.append(p)
            fresh.append(p)
        }
        return fresh
    }
    /// Quick fights: a name of its own for everyone, since they are ranked.
    private func name(_ side: Side) -> String {
        if !quick { return names.isEmpty ? "n.º 1" : names.remove(at: min(names.count - 1, Int(dice() * Float(names.count)))) }
        let base = freeForAll ? CALLSIGNS.blue + CALLSIGNS.red : side == BLUE ? CALLSIGNS.blue : CALLSIGNS.red
        let i = side == BLUE ? named.blue : named.red
        if side == BLUE { named.blue += 1 } else { named.red += 1 }
        return base[i % base.count] + (i >= base.count ? " \(i / base.count + 1)" : "")
    }

    func takeOver(_ p: Plane) {
        player = p
        p.controls.throttle = 1
    }
    /// A new aircraft for the player, where the enemy is farthest away.
    func newPlayer() -> Plane {
        let red = planes.filter { $0.side == RED && $0.alive }, d = rules.radius * 0.45
        func room(_ v: Vec2) -> Float { red.reduce(1e5) { min($0, flatLength($1.pos.x - v.x, $1.pos.y - v.y)) } }
        let corners: [Vec2] = [[d, -d], [-d, -d], [d, d], [-d, d]]
        let c = corners.reduce(corners[0]) { room($1) > room($0) ? $1 : $0 }
        safeUntil = time + 3
        missiles = magazine
        if let post { return manPost(post) }
        if gunner { return newGunner() }
        return send(.player, BLUE, choice.plane, 1, [c.x, c.y, max(rules.level, above(c.x, c.y, 220))], .zero)[0]
    }
    /// The player's bomber: its pilot goes from one target to the next, over and over.
    private func newGunner() -> Plane {
        let a = rad((rules.from.x + rules.from.y) / 2), r = rules.radius * 0.8
        let p = send(.player, BLUE, .sb2, 1, [cos(a) * r, sin(a) * r, rules.bombersAt], [rules.at.x, rules.at.y, 0])[0]
        p.silenced.insert(0) // that gun is the player's
        raids(p)
        return p
    }
    /// Bombs one target after another for as long as it flies.
    private func raids(_ p: Plane) {
        p.pilot.orders.attack = .boss
        p.pilot.orders.altitude = p.pos.z
        let left = assets.filter { $0.hp > 0 }
        if !left.isEmpty { aim(p, at: left[strikers.count % left.count]) }
    }
    /// The next aircraft after being shot down, or nil if there are none left.
    func nextPlane() -> Plane? {
        if lives <= 0 { return nil }
        if let stock, friendsFlying >= stock {
            // No aircraft to spare: a friend hands over theirs.
            planes.first { $0.side == BLUE && $0 !== player && $0.alive && !isBomber($0) }?.state = .gone
        }
        return newPlayer()
    }
    var takeOverText: String { post != nil ? (lives == 1 ? t("The last gun") : t("{n} guns left", ["n": lives])) : lives == 1 ? t("Last aircraft") : t("{n} aircraft left", ["n": lives]) }

    // ---- Upgrades ----

    /// Takes one of the upgrades on offer.
    func choose(_ u: UpgradeInfo) {
        offer = nil
        equip(u)
        pause = 2.5
    }
    private func equip(_ u: UpgradeInfo) {
        loadout.add(u.id)
        if player.alive { player.spec = playerSpec }
        hitEase = real ? REAL_EASE : EASE + loadout.mods.ease
        if u.id == "life" || u.id == "gun" { lives += 1 }
        if u.id == "rack" { missiles = min(magazine, missiles + 2) }
        if u.id == "crews" { for a in assets where a.hp > 0 { a.hp = min(100, a.hp + 40) } }
    }
    private func pickFrom() -> [UpgradeInfo] {
        loadout.offer(CHOICES) { u in
            (!real || !ARCADE_ONLY.contains(u.id)) && (u.id != "crews" || !assets.isEmpty) && (u.kind != .missiles || rules.gunsOnly != true) && (!gunner || !NOT_GUNNER.contains(u.id)) && (post != nil ? !NOT_POST.contains(u.id) : u.post != true) && (u.id != "wingman" || crew == nil) && (u.id != "proof" || choice.weather.gust > 0.2)
        }
    }
    /// Games that start at a later wave: some upgrades picked at random, one per wave skipped.
    func catchUp(_ waves: Int) { for _ in 0..<waves { if let u = pickFrom().first { equip(u) } } }

    // ---- Waves ----

    /// Friends flying with the player.
    var squadron: Int {
        if post != nil { return 0 }
        if let crew { return crew.reduce(0) { $0 + ($1.fate == .ok ? 1 : 0) } }
        if quick { return freeForAll ? 0 : max(0, choice.blue - 1) }
        return (rules.friends ?? SQUADRON) + loadout.mods.wingmen
    }
    /// How many of them there can be: in a campaign, no more than there are aircraft.
    var flight: Int { stock.map { min(squadron, $0 - 1) } ?? squadron }
    /// What they fly.
    var friendly: PlaneID { gunner ? .i16 : choice.plane }

    func startWave() {
        tidy()
        let me = player!
        wave += 1
        let n = wave, story = rules.waves ?? MISSION
        var w = quick ? quickWave(choice.plane, max(1, choice.planes - squadron - 1)) : rules.mode == .endless ? endlessWave(n) : story[min(n, story.count) - 1]
        let total = w.fighters.reduce(0) { $0 + $1.count }, aces = w.fighters.reduce(0) { $0 + ($1.aces ? $1.count : 0) }
        if quick { split(&w) }
        fighting = true
        waveTime = 0
        lowTotal = 0
        // Fighters come from ahead, or from the middle if the player is near the edge.
        let ahead = me.pos.flatLen > rules.radius * 0.5 ? atan2(-me.pos.y, -me.pos.x) : atan2(me.fwd.y, me.fwd.x)
        if freeForAll { scatterRivals(w.fighters) } else {
            let flights = !quick ? w.fighters : w.fighters.flatMap { f in stride(from: 0, to: f.count, by: FLIGHT).map { Flight(f.plane, min(FLIGHT, f.count - $0), aces: f.aces) } }
            for (i, f) in flights.enumerated() {
                let a = ahead + (Float(i) - Float(flights.count - 1) / 2) * (quick ? 2.4 / Float(flights.count) : 0.8), d = 1300 + Float(quick ? i % 3 : i) * 200
                var at = Vec3(me.pos.x + cos(a) * d, me.pos.y + sin(a) * d, 0).limited(rules.radius * 0.8)
                at.z = clamp(max(above(at.x, at.y, 200), me.pos.z) + (quick ? Float(i % 4) * 90 : 0), 0, rules.ceiling - 250)
                send(f.aces ? .ace : .grunt, RED, f.plane, f.count, at, me.pos)
            }
        }
        raidSize = Float(w.bombers?.count ?? 1)
        if let b = w.bombers { sendBombers(b.plane, b.count) }
        if let boss = w.boss { if assets.isEmpty { sendBosses(ahead, [boss]) } else { sendBombers(boss, 1, .boss) } }
        if quick { sendBosses(ahead, choice.bosses) }
        let below = landForces(quick ? choice.ground : w.ground ?? 0)
        let strike = rules.strike.map(sendStrike) ?? 0, lorries = w.column.map(sendColumn) ?? 0
        // The squadron is brought back to strength, on both sides of the player.
        relief = RELIEF
        let friends = friendsFlying, wanted = quick ? room.blue : flight
        if friends < wanted {
            for i in friends..<wanted {
                // Beyond the first ten, more lines behind and above.
                let row = Float(1 + (i % 10) / 2), line = Float(i / 10)
                var at = me.pos - me.fwd * (50 * row + 120 * line) + me.left * ((i % 2 == 1 ? -45 : 45) * row)
                at.z = max(at.z, min(at.z + 50 * line, rules.ceiling - 100))
                if crew != nil { board(at, me) } else { send(quick && i % 8 == 7 ? .ace : .wingman, BLUE, friendly, 1, at, at + me.fwd) }
            }
        }
        let bosses = flyingBosses.count
        started = (allies, enemiesLeft - bosses)
        announceWave(w, n, fighters: total, aces: aces, below: below, strike: strike, lorries: lorries)
    }
    /// The largest fights: some of them come later.
    private func split(_ w: inout Wave) {
        let later = min(1, Float(AIRBORNE) / Float(max(1, choice.planes))), reds = w.fighters.reduce(0) { $0 + $1.count }
        room = (Int((Float(squadron) * later).rounded()), Int((Float(reds) * later).rounded(.up)))
        if later >= 1 { return }
        var late: [Late] = []
        for i in w.fighters.indices {
            let f = w.fighters[i], now = Int((Float(f.count) * later).rounded(.up))
            for _ in now..<f.count { late.append(Late(plane: f.plane, ace: f.aces)) }
            w.fighters[i].count = now
        }
        dice.shuffle(&late)
        reserve = ((0..<max(0, squadron - room.blue)).map { Late(plane: choice.plane, ace: $0 % 8 == 7) }, late)
    }
    /// Shows what is coming.
    private func announceWave(_ w: Wave, _ n: Int, fighters count: Int, aces: Int, below: Int, strike: Int, lorries: Int) {
        if quick {
            let what = freeForAll ? "\(t("Free for all"))\n\(t("{n} rivals: be the last one flying", ["n": count]))" : "\(t("{a} against {b}", ["a": squadron + 1, "b": count]))\n\(t("Shoot them all down"))"
            announce(what + bossNews, choice.bosses.isEmpty ? 3 : 5)
            return
        }
        let short = t("Wave {n}", ["n": n])
        if let boss = w.boss {
            announce("\(short): \(t(boss.spec.name))\n\(boss == .zeppelin ? t("Burn its six gas cells, one after another") : t("Knock out all six engines"))" + (assets.isEmpty ? "" : "\n\(t("It keeps bombing until it falls"))"), 6)
            return
        }
        var text = waves.map { t("Wave {n} of {all}", ["n": n, "all": $0]) } ?? short
        text += "\n" + (aces == 0 ? t("{n} fighters", ["n": count]) : aces == 1 ? t("{n} fighters, one an ace", ["n": count]) : t("{n} fighters, {aces} of them aces", ["n": count, "aces": aces]))
        if let b = w.bombers { text += "\n" + t(b.plane == .ju87 ? "{n} {type} dive bombers: catch them before they dive!" : "{n} {type} bombers on their way: stop them!", ["n": b.count, "type": b.plane.spec.nick]) }
        if below > 0 { text += "\n" + t(rules.sea ? "Extra points: {n} gunboats at sea" : "Extra points: {n} targets on the ground", ["n": below]) }
        let task = post != nil ? t("Hold fire to use all the guns. Aim at the circle ahead of them.") : gunner ? t("Your pilot flies the bomber. Keep the fighters off its tail!") : strike > 0 ? t("{n} Katiuskas on their way to the airfield: cover them!", ["n": strike]) : lorries > 0 ? t("{n} lorries on the road: don’t let them through!", ["n": lorries]) : ""
        if !task.isEmpty { text += "\n" + task }
        announce(text, w.bombers != nil || below > 0 || !task.isEmpty ? 5 : 3)
    }
    private var bossNews: String {
        if choice.bosses.isEmpty { return "" }
        var out: [String] = []
        for id in choice.bosses where !out.contains(where: { $0.hasSuffix(id.spec.nick) }) {
            let n = choice.bosses.reduce(0) { $0 + ($1 == id ? 1 : 0) }
            out.append(n > 1 ? "\(n) × \(id.spec.nick)" : id.spec.nick)
        }
        return "\n\(t("Super bosses")): " + out.joined(separator: ", ")
    }

    /// Free for all: one by one, all round the player and at every height, each flying its own way.
    private func scatterRivals(_ fighters: [Flight]) {
        let me = player!, all = fighters.flatMap { f in (0..<f.count).map { _ in (f.plane, f.aces) } }
        for (i, (plane, ace)) in all.enumerated() {
            // The golden angle spreads them evenly over the disc, leaving some room round the player.
            let a = Float(i) * 2.39996, r = rules.radius * 0.8 * ((Float(i) + 0.5) / Float(all.count)).squareRoot()
            var at = Vec3(cos(a) * r, sin(a) * r, 0)
            if (at - me.pos).flatLen < 450 { at = -at }
            at.z = clamp(max(above(at.x, at.y, 200), me.pos.z - 100 + Float(i % 5) * 80), 0, rules.ceiling - 200)
            let way = dice() * 2 * .pi
            send(ace ? .ace : .grunt, RED, plane, 1, at, at + Vec3(cos(way), sin(way), 0) * 500)
        }
    }

    /// Quick fights: whoever was waiting takes the place of those shot down, from the edge of the area.
    func arrive() {
        if time < nextArrival || (reserve.blue.isEmpty && reserve.red.isEmpty) { return }
        nextArrival = time + ARRIVALS
        let me = player!
        for side in [BLUE, RED] {
            let waiting = side == BLUE ? reserve.blue : reserve.red, flying = planes.reduce(0) { $0 + ($1.side == side && $1.alive && $1 !== me && $1.boss == nil ? 1 : 0) }
            let n = min(FLIGHT, waiting.count, (side == BLUE ? room.blue : room.red) - flying)
            if n <= 0 || (n < 3 && waiting.count >= 3) { continue }
            // Friends from behind the player, enemies from anywhere else.
            let home = atan2(me.pos.y, me.pos.x), a = side == BLUE ? home : home + .pi + (dice() - 0.5) * 3, r = rules.radius * 0.82
            var at = Vec3(cos(a) * r, sin(a) * r, 0)
            at.z = clamp(max(above(at.x, at.y, 220), rules.level + dice() * 250), 0, rules.ceiling - 200)
            for (i, one) in waiting.prefix(n).enumerated() {
                let slot = at + Vec3(Float(i % 3) * 40 - 40, Float(i / 3) * 45, Float(i % 2) * 25)
                send(one.ace ? .ace : side == BLUE ? .wingman : .grunt, side, one.plane, 1, slot, .zero)
            }
            if side == BLUE { reserve.blue.removeFirst(n) } else { reserve.red.removeFirst(n) }
            news(t(side == BLUE ? "{n} more blue aircraft arrive" : "{n} more red aircraft arrive", ["n": n]))
        }
    }

    /// Quick fights: the bosses, spread out on the far side of the area.
    private func sendBosses(_ ahead: Float, _ all: [PlaneID]) {
        for (i, plane) in all.enumerated() {
            let a = ahead + (Float(i) - Float(all.count - 1) / 2) * min(0.75, 4.4 / Float(all.count)), r = rules.radius * (0.5 + 0.18 * Float(i % 2))
            var at = Vec3(cos(a) * r, sin(a) * r, 0)
            at.z = clamp(max(above(at.x, at.y, 260), rules.level + 60 + Float(i % 3) * 110), 0, rules.ceiling - 220)
            let p = send(.boss, RED, plane, 1, at, .zero)[0]
            p.pilot.orders.roam = true
            p.pilot.orders.altitude = at.z
            wander(p)
            if plane == .hydra { p.boss?.nextLaunch = time + 8 }
        }
    }
    /// Somewhere else to go, across the area and not over the highest ground.
    private func wander(_ p: Plane) {
        let from = atan2(p.pos.y, p.pos.x)
        var best = Float.infinity
        for _ in 0..<6 {
            let a = from + .pi + (dice() - 0.5) * 2.2, r = rules.radius * (0.25 + 0.4 * dice()), x = cos(a) * r, y = sin(a) * r
            var high = -Float.infinity
            for k: Float in [0.25, 0.5, 0.75, 1] { high = max(high, ground(p.pos.x + (x - p.pos.x) * k, p.pos.y + (y - p.pos.y) * k) ?? 0) }
            if high >= best { continue }
            best = high
            p.pilot.orders.goal = [x, y, 0]
        }
    }
    /// Bosses of quick fights change course; carrier airships launch fighters from under the hull.
    func leadBosses() {
        for i in planes.indices {
            let p = planes[i]
            guard let b = p.boss, p.alive, p.pilot.orders.roam else { continue }
            if (p.pilot.orders.goal - p.pos).flatLen < (p.airship ? 250 : 600) { wander(p) }
            if time < b.nextLaunch { continue }
            b.nextLaunch = time + LAUNCH.every
            b.brood.removeAll { !$0.alive }
            for k in 0..<LAUNCH.together where b.brood.count < LAUNCH.most {
                var at = p.pos + p.fwd * (40 - Float(k) * 55)
                at.z -= (p.spec.hull?.radius ?? 15) + 14
                b.brood += send(.grunt, RED, quickTypes(choice.plane)[0], 1, at, at + p.fwd)
            }
        }
    }

    /// Bombers fly in from outside the area, side by side, each towards its own target.
    private func sendBombers(_ plane: PlaneID, _ count: Int, _ cast: Cast = .bomber) {
        let a = rad(rules.from.x + dice() * (rules.from.y - rules.from.x)), goal = Vec3(rules.at.x, rules.at.y, 0), dir = Vec3(cos(a), sin(a), 0)
        // Far enough for about a minute's flight.
        let speed = plane.spec.vmax * 0.35 + 42, d = plane == .zeppelin ? 1500 : plane == .ju87 ? speed * 48 : max(rules.radius * 0.95, speed * 55)
        let high = min(rules.ceiling - 200, rules.bombersAt + (plane == .ju87 ? 350 : 0)), left = assets.filter { $0.hp > 0 }
        for i in 0..<count {
            let off = (Float(i) - Float(count - 1) / 2) * max(90, plane.spec.span * 3.5)
            let at = goal + dir * (d + abs(off) * 0.6) + Vec3(-dir.y * off, dir.x * off, high + Float(i % 2) * 40)
            let p = send(cast, RED, plane, 1, at, goal)[0]
            if !left.isEmpty { aim(p, at: left[i % left.count]) }
        }
    }
    func aim(_ p: Plane, at a: Asset) {
        p.prey = a
        p.pilot.orders.goal = a.pos
    }
    /// Attacks: blue bombers on their way to the enemy's targets.
    private func sendStrike(_ count: Int) -> Int {
        strikers.removeAll { !($0.alive && gunner) }
        runs = 0
        let me = player!, goal = Vec3(rules.at.x, rules.at.y, 0), a = rad(rules.from.x + dice() * (rules.from.y - rules.from.x)), dir = Vec3(cos(a), sin(a), 0), left = assets.filter { $0.hp > 0 }
        raidSize = Float(count)
        for i in strikers.count..<max(count, strikers.count) {
            let off = (Float(i) - Float(count - 1) / 2) * 75
            var at = gunner ? me.pos + me.left * ((i % 2 == 1 ? -1 : 1) * 60 * Float(1 + i / 2)) - me.fwd * 50 : goal + dir * (rules.radius * 0.95 + abs(off) * 0.5) + Vec3(-dir.y * off, dir.x * off, 0)
            at.z = rules.bombersAt + Float(i % 3 - 1) * 35
            let p = send(.striker, BLUE, .sb2, 1, at, goal)[0]
            strikers.append(p)
            if gunner { raids(p) } else if !left.isEmpty { aim(p, at: left[i % left.count]) }
        }
        return strikers.count
    }

    /// Forgets aircraft that are gone, and lets go of whoever they knew.
    private func tidy() {
        planes.removeAll { p in
            if p.state != .gone || p === player { return false }
            forget(p)
            return true
        }
        for p in planes {
            if p.lastHitBy?.state == .gone && p.lastHitBy !== player { p.lastHitBy = nil }
            if p.pilot.orders.leader?.state == .gone { p.pilot.orders.leader = nil }
        }
    }
    func forget(_ p: Plane) {
        p.lastHitBy = nil
        if p.alive { p.state = .gone }
        p.pilot?.target = nil
        p.pilot?.orders.leader = nil
        p.boss?.brood = []
    }

    // ---- On the ground and at sea ----

    /// Puts red forces where there is room: boats off the city, lorries and guns elsewhere. Returns how many are there.
    private func landForces(_ count: Int) -> Int {
        targets.removeAll { $0.hp <= 0 }
        let sea = rules.sea
        var left = count - targets.count, tries = 0
        while left > 0 && tries < 400 {
            tries += 1
            let a = dice() * 2 * .pi, r = rules.radius * 0.8 * dice().squareRoot(), x = cos(a) * r, y = sin(a) * r
            guard let h0 = ground(x, y), let h1 = ground(x + 45, y), let h2 = ground(x - 45, y), let h3 = ground(x, y + 45), let h4 = ground(x, y - 45) else { continue }
            let low = min(h0, h1, h2, min(h3, h4)), high = max(h0, h1, h2, max(h3, h4))
            if sea ? high > 0.8 : high - low > 16 || low < 1 { continue }
            if targets.contains(where: { flatLength($0.pos.x - x, $0.pos.y - y) < 260 }) || assets.contains(where: { flatLength($0.pos.x - x, $0.pos.y - y) < 420 }) { continue }
            let heading = dice() * 2 * .pi, group: [Target.Force] = sea ? [.boat] : Array([Target.Force.gun, .truck, .truck].prefix(left))
            for (i, kind) in group.enumerated() {
                var pos = Vec3(x + cos(heading) * Float(i) * 17, y + sin(heading) * Float(i) * 17, 0)
                pos.z = ground(pos.x, pos.y) ?? low
                targets.append(Target(id: newID(), kind, RED, pos, heading: heading))
            }
            left -= group.count
        }
        return targets.count
    }
    private func newID() -> Int {
        nextID += 1
        return nextID - 1
    }
    func workForces(_ dt: Float) {
        for q in targets {
            if q.kind == .boat {
                // Slow circles, but never ashore.
                let speed: Float = q.hp > 0 ? 9 : 0
                q.vel = Vec3(cos(q.heading), sin(q.heading), 0) * speed
                let ahead = ground(q.pos.x + q.vel.x * 14, q.pos.y + q.vel.y * 14)
                if q.hp > 0 { q.heading += dt * ((ahead ?? 0) > 0.8 ? 0.5 : 0.03) }
                q.pos = (q.pos + q.vel * dt).with(z: 0)
            }
            if q.hp <= 0 || q.range <= 0 { continue }
            let wait = (q.wait ?? 1 + dice() * 2) - dt
            q.wait = wait
            if wait > 0 { continue }
            q.wait = 1.5 + dice() * 1.3 - 0.6 * choice.skill
            var best: Plane?, near = q.range
            for p in enemies(of: RED) where p.alive && p.side == BLUE {
                let d = distance(p.pos, q.pos) * (p === player ? 0.8 : 1)
                if d < near { near = d; best = p }
            }
            guard let best, best.pos.z >= q.pos.z + 15 else { continue }
            // Bursts near where the aircraft will be: turning throws them off.
            burst(best, lead: 0.25, stray: 26 + near * 0.05 * (1.4 - choice.skill), reach: 22, damage: 13, over: 28)
        }
    }

    /// Lorries one behind the other, the first some way down the road.
    private func sendColumn(_ count: Int) -> Int {
        for i in 0..<count {
            let q = Target(id: newID(), .truck, RED, .zero, heading: 0)
            q.along = 2600 + Float((count - 1 - i) * 34 + (i % 3) * 6)
            targets.append(q)
        }
        driveColumn(0)
        return count
    }
    var lorries: Int { targets.reduce(0) { $0 + ($1.along != nil ? 1 : 0) } }
    func driveColumn(_ dt: Float) {
        guard let road = rules.road, road.count > 1 else { return }
        var through: [Target] = []
        for q in targets {
            guard let before = q.along else { continue }
            if q.hp <= 0 { q.along = nil; continue }
            var left = before + LORRY * dt, i = 0, long: Float = 0
            q.along = left
            while i < road.count - 1 {
                long = distance(road[i + 1], road[i])
                if left < long { break }
                left -= long
                i += 1
            }
            if i == road.count - 1 {
                through.append(q)
                leaked += 1
                news(t("A lorry has got through"))
                continue
            }
            let a = road[i], b = road[i + 1], at = mix(a, b, t: left / long)
            q.heading = atan2(b.y - a.y, b.x - a.x)
            q.pos = [at.x, at.y, ground(at.x, at.y) ?? q.pos.z]
            q.vel = Vec3(cos(q.heading), sin(q.heading), 0) * LORRY
        }
        if !through.isEmpty { targets.removeAll { q in through.contains { $0 === q } } }
    }

    /// Ships and camp: on the ground, smoking when hit.
    func keepAssets(_ dt: Float) {
        for a in assets {
            if !a.afloat, let g = ground(a.pos.x, a.pos.y) { a.pos.z = g }
            if a.hp <= 0 { a.gone += dt }
            if a.hp >= 75 || a.gone >= 30 || dice() >= dt * 12 { continue }
            let bad = 1 - a.hp / 100, at = a.pos + Vec3((dice() - 0.5) * a.half.x, (dice() - 0.5) * a.half.y, 8)
            effects.puff(at, [3, 1.5, 11], size: 5 + 5 * bad, grow: 4, life: 6, color: [0.06, 0.06, 0.06], to: [0.25, 0.25, 0.25], alpha: 0.3 + 0.3 * bad, drag: 0.4, spread: 3, speed: 1.5)
            if bad > 0.4 { effects.puff(at, size: 5, grow: -4, life: 0.7, color: [1, 0.5, 0.1], to: [0.8, 0.12, 0.01], alpha: 0.8, rise: 8, spread: 3, speed: 2) }
        }
    }

    // ---- Won or lost ----

    private func lose(_ why: String) {
        ending = why
        outcome = .lost
    }
    func judge() {
        if outcome != .running { return }
        let strike = rules.strike != nil, allLost = !assets.contains { $0.hp > 0 }
        if strike && fighting && allLost {
            award(1000 + Float(lives) * 500, t("All the targets destroyed"))
            outcome = .won
            return
        }
        if leaked > rules.leak ?? .max { return lose(t("Too many lorries have got through.")) }
        if !strike && !assets.isEmpty && allLost {
            switch rules.assets {
            case .ships: return lose(t("All the ships have been sunk."))
            case .airfield: return lose(t("The airfield has been destroyed."))
            case .station: return lose(t("The radar station has been destroyed."))
            case .bridges: return lose(t("All the bridges have been cut."))
            case .suspension: return lose(t("The bridge has fallen."))
            case .yards: return lose(t("Everything the battery defends has been destroyed."))
            default: return lose(t("The camp has been destroyed."))
            }
        }
        if !fighting || enemiesLeft > 0 || lives <= 0 || lorries > 0 { return }
        // The bombers still have to drop their load.
        if gunner && post == nil && runs < 1 + strikers.reduce(0, { $0 + ($1.alive ? 1 : 0) }) { return }
        if strike && !gunner && (strikers.contains { $0.alive && !$0.pilot.bombed } || !bombs.isEmpty || !pendingDrops.isEmpty) { return }
        fighting = false
        if let last = lastDown, time - last.at < 0.5 { finale = last.p }
        if quick {
            award(500 + Float(lives) * 500, freeForAll ? t("Last one flying") : t("Victory"))
            outcome = .won
            return
        }
        let last = waves.map { wave >= $0 } ?? false
        if strike && last { return lose(t("The targets are still standing.")) }
        let standing = strike ? 0 : assets.reduce(0) { $0 + ($1.hp > 0 ? 1 : 0) }, cleared = t("Wave {n} cleared", ["n": wave])
        award(200 + 100 * Float(standing) + max(0, 600 - 6 * waveTime), cleared)
        if last {
            award(Float(lives) * 500, t(post != nil ? "{n} guns left" : "{n} aircraft left", ["n": lives]))
            outcome = .won
            return
        }
        let me = player!
        if me.alive {
            me.hp = min(me.spec.hp, me.hp + 40)
            me.harm.repair(0.45)
            me.glidingSince = nil
            me.ammo = Int(me.spec.ammo)
        }
        if !strike { for a in assets where a.hp > 0 { a.hp = min(100, a.hp + 25) } }
        var extra = t(post != nil ? "The battery has been repaired" : "Your aircraft has been patched up")
        if rules.mode == .endless && wave % 5 == 0 {
            lives += 1
            extra = t(post != nil ? "One more gun" : "An extra aircraft")
            if let lost = assets.first(where: { $0.hp <= 0 }) {
                lost.hp = 100
                lost.gone = 0
                extra = t(post != nil ? "One more gun, and a station rebuilt" : rules.assets == .ships ? "An extra aircraft and a new ship" : rules.assets == .camp ? "An extra aircraft and part of the camp rebuilt" : "An extra aircraft and part of what you defend rebuilt")
            }
        }
        pause = BREAK
        let some = pickFrom()
        offer = some.isEmpty ? nil : some
        announce("\(cleared)\n\(extra)", 3)
    }
}
