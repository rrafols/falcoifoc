// Shooting, and what it does: guns, bullets, bombs, missiles, collisions and the ground.
import Core
import Foundation
import simd

/// The dorsal gun of the SB-2, when the player fires it.
let TURRET = (rate: Float(20), damage: Float(2.1), speed: Float(850))

/// Quick fights, between computer pilots of average skill. Share of the damage, how far off they shoot, and the chance that a
/// hit breaks the part, per point of damage (per bullet, the fastest-firing guns would win every fight): without it nobody
/// falls until all are worn down, and then the larger team wins without a loss.
private let TEAMS = (grip: Float(0.3), miss: Float(0.04), lucky: Float(1) / 270), ALL = (grip: Float(0.15), miss: Float(0.014), lucky: Float(0))
/// Better pilots shoot closer.
private func spread(_ skill: Float) -> Float { 1.4 - 0.8 * skill }

extension World {
    private var even: (grip: Float, miss: Float, lucky: Float) { freeForAll ? ALL : TEAMS }

    // ---- Guns ----

    func shoot(_ p: Plane, _ at: Vec3, _ dir: Vec3, _ speed: Float, _ damage: Float, _ spread: Float) {
        let vel = (dir + Vec3(dice.bell(), dice.bell(), dice.bell()) * spread).unit * speed + p.vel
        var meets = Float.infinity
        if p === player && vel.z < -20 {
            // Time to impact, for the dust the player sees.
            for i in 1..<18 {
                let s = Float(i) * 0.1
                if let g = ground(at.x + vel.x * s, at.y + vel.y * s), at.z + vel.z * s < g { meets = s - 0.05; break }
            }
        }
        shots += 1
        bullets.append(Bullet(pos: at, prev: at, vel: vel, life: 1.7, damage: damage, by: p, tracer: shots % 3 == 0 || (p === player && shots % 2 == 0), ground: meets))
    }

    func guns(_ p: Plane, _ dt: Float) {
        if !p.alive { return }
        if let gun = p.spec.guns.first {
            p.gunTimer = max(p.gunTimer - dt, -dt)
            if p.controls.fire && p.ammo > 0 {
                while p.gunTimer <= 0 {
                    p.gunTimer += 1 / gun.rate
                    if p.real { p.ammo -= 1 }
                    for g in p.spec.guns {
                        let at = p.quat.act(g.at) + p.pos
                        // Guns converge 250 m ahead.
                        shoot(p, at, assist(p, at, g.speed) ?? (p.pos + p.fwd * 250 - at).unit, g.speed, g.damage, 0.0028)
                    }
                    if p === player || distance_squared(p.pos, player.pos) < 1200 * 1200 { sound(.gun, p.pos) }
                }
            }
        }
        let turrets = p.spec.turrets
        if turrets.isEmpty { return }
        p.turretTimer -= dt
        if p.turretTimer > 0 { return }
        p.turretTimer = 0.09
        // Gunners: short bursts at the nearest attacker in reach.
        if (time + Float(p.id) * 0.7).truncatingRemainder(dividingBy: 3.2) > 1.5 { return }
        for (i, gunner) in turrets.enumerated() where !p.silenced.contains(i) {
            let at = p.quat.act(gunner.at) + p.pos, axis = p.quat.act(gunner.dir).unit, cone = cos(rad(gunner.cone))
            var best: Plane?, near: Float = 360
            for e in enemies(of: p.side) where e.alive && e !== p {
                let v = e.pos - at, d = v.len
                if d < near && dot(v, axis) / d > cone { near = d; best = e }
            }
            guard let best else { continue }
            shoot(p, at, (best.pos + (best.vel - p.vel) * (near / 750) - at).unit, 750, 0.7, 0.045)
        }
    }

    /// The player's guns bend towards an enemy close to the line of fire; the others' shots stray.
    private func assist(_ p: Plane, _ from: Vec3, _ speed: Float) -> Vec3? {
        if real { return nil }
        // Bullets slow down a little on the way, and get the aircraft's own speed too: out of the direction with it.
        func bend(_ lead: Vec3, _ d: Float) -> Vec3 { ((lead - from) * ((speed * 0.93 + p.speed) / d) - p.vel).unit }
        if p !== player {
            guard let q = target(of: p), q.alive, distance_squared(q.pos, p.pos) <= 450 * 450 else { return nil }
            var lead = leadPoint(p, aimPoint(q), q.vel, speed * 0.93)
            let d = distance(lead, p.pos)
            if dot(lead - p.pos, p.fwd) / d < 0.99 { return nil }
            var miss = d * (q === player ? aimAtPlayer : quick ? even.miss * spread(p.side == BLUE ? FRIENDS : choice.skill) : p.side == BLUE ? 0.012 : stock != nil ? 0.014 : 0.03)
            miss *= 1 + 0.35 * choice.weather.gust + (dark ? 0.35 : 0) // gusts and the dark spoil everyone's aim
            lead += dice.cube(miss / 2)
            return bend(lead, d)
        }
        var best = cos(rad(5)), found: Vec3?
        func consider(_ at: Vec3, _ vel: Vec3) {
            let lead = leadPoint(p, at, vel, speed * 0.93), d = distance(lead, p.pos), off = dot(lead - p.pos, p.fwd) / d
            if off < best { return }
            best = off
            found = bend(lead, d)
        }
        for e in planes where e.side != p.side && e.alive && distance(e.pos, p.pos) <= 700 + (e.spec.hull?.half ?? 0) { consider(aimPoint(e), e.vel) }
        for q in targets where q.hp > 0 && q.side != p.side && distance(q.pos, p.pos) <= 700 { consider(q.pos + UP, q.vel) }
        return found
    }

    // ---- The gunner's turret ----

    /// The gun can't point down through its own aircraft.
    var turretFree: Bool { post != nil ? turretAim.z > -0.3 : dot(turretAim, player.up) > -0.22 }
    /// Where to aim from a moving turret at a moving target.
    func turretLead(_ e: Plane) -> Vec3 {
        let me = player!, at = aimPoint(e)
        var s = distance(at, me.pos) / TURRET.speed, to = at
        for _ in 0..<(post != nil ? 5 : 2) {
            to = at + (e.vel - me.vel) * s
            s = distance(to, me.pos) / (TURRET.speed * (post != nil && s > 1 ? 1 : 0.95))
        }
        to.z += 4.9 * s * s
        return to
    }
    func fireTurret(_ dt: Float) {
        let me = player!, mods = loadout.mods
        if let post { serve(post, me, dt) }
        turretTimer = max(0, turretTimer - dt)
        me.controls.fire = trigger && turretFree
        if !me.controls.fire { return }
        while turretTimer < dt {
            turretTimer += 1 / (TURRET.rate * mods.rate)
            let at = post != nil ? me.pos - me.up * 0.53 + turretAim * 2.8 : me.quat.act(me.spec.turrets[0].at) + me.pos + turretAim * 1.4
            var best = cos(rad((post != nil ? 2.5 : 4) + mods.ease * 2)), dir = turretAim
            if !real {
                for e in enemies(of: BLUE) where e.alive && distance(e.pos, me.pos) <= (post != nil ? 1000 : 650) {
                    let lead = (turretLead(e) - at).unit, off = dot(lead, turretAim)
                    if off > best { best = off; dir = lead }
                }
            }
            shoot(me, at, dir, TURRET.speed, TURRET.damage * mods.damage, 0.004)
            sound(.gun, me.pos)
        }
    }

    // ---- Bullets ----

    func moveBullets(_ dt: Float) {
        for i in bullets.indices.reversed() {
            bullets[i].life -= dt
            bullets[i].ground -= dt
            if bullets[i].life <= 0 {
                bullets.swapAt(i, bullets.count - 1)
                bullets.removeLast()
                continue
            }
            bullets[i].prev = bullets[i].pos
            var v = bullets[i].vel * (1 - (bullets[i].by.real ? BULLET_DRAG : 0.28) * dt)
            v.z -= G * dt
            bullets[i].vel = v
            bullets[i].pos += v * dt
        }
    }

    /// Damage of a bullet when it arrives. Realistic: those that don't explode do it with the speed they have left.
    private func punch(_ b: Bullet, _ p: Plane) -> Float {
        if !b.by.real || b.damage >= 4 { return b.damage }
        return b.damage * clamp(length_squared(b.vel - p.vel) / (800 * 800), 0.25, 1.4)
    }

    func hits() {
        if bullets.isEmpty { return }
        nearBlue.fill(air.blue)
        nearRed.fill(air.red)
        next: for i in bullets.indices {
            let b = bullets[i]
            if b.life <= 0 { continue }
            if b.ground <= 0 {
                bullets[i].life = 0
                effects.dust(b.pos)
                continue
            }
            for p in (b.by.side == BLUE ? nearRed : nearBlue).at(b.pos) where p.alive && p !== b.by {
                let off = b.pos - p.pos, r = reach(of: p)
                if abs(off.x) > r || abs(off.y) > r || abs(off.z) > r { continue }
                let inv = p.quat.inverse, to = inv.act(off), from = inv.act(b.prev - p.pos)
                let s = p.spec, easy = b.by === player ? hitEase : 0
                var body: Float?, wing: Float?
                // The battery: anything that comes close to the platform.
                if p.fixed { body = segmentBox(from, to, 0, 5, 5, 5) } else if let boss = p.boss { body = boss.trace(from, to, easy) } else {
                    body = segmentBox(from, to, -s.length * 0.12, s.length * 0.5, s.length * 0.055 + 0.25 + easy, s.length * 0.06 + 0.35 + easy)
                    wing = segmentBox(from, to, s.length * 0.02, s.area / s.span / 2.2, s.span / 2, (s.id == .i15 || s.id == .cr32 ? 0.85 : 0.3) + easy)
                }
                guard let k = body ?? wing else { continue }
                bullets[i].life = 0
                let at = mix(b.prev, b.pos, t: k), hit = punch(b, p)
                impact(p, mix(from, to, t: k), body == nil, hit, b.by, at, b.vel)
                effects.spark(at, p.vel)
                // Engine, pilot and tanks are in the fuselage.
                hurt(p, hit * (body != nil ? 0.8 + dice() * 1.2 : 0.35 + dice() * 0.4), b.by)
                if b.by === player { sound(.hit, at) }
                if p === player { sound(.struck, at) }
                continue next
            }
            if b.vel.z > 0 { continue }
            for q in targets where q.side != b.by.side && q.hp > 0 {
                if abs(b.pos.x - q.pos.x) > 35 || abs(b.pos.y - q.pos.y) > 35 || b.pos.z > q.pos.z + 30 { continue }
                let c = cos(-q.heading), s = sin(-q.heading), half = q.half
                func into(_ v: Vec3) -> Vec3 {
                    let d = v - q.pos
                    return Vec3(d.x * c - d.y * s, d.x * s + d.y * c, d.z)
                }
                guard let k = segmentBox(into(b.prev), into(b.pos), 0, half.x + 0.6, half.y + 0.6, half.z + 0.4, half.z) else { continue }
                bullets[i].life = 0
                let at = mix(b.prev, b.pos, t: k)
                effects.spark(at, [0, 0, 3])
                if b.by === player { sound(.hit, at) }
                damage(q, b.damage, b.by)
                continue next
            }
        }
    }

    /// A bullet has gone in at a point of the body frame.
    private func impact(_ p: Plane, _ inside: Vec3, _ wing: Bool, _ raw: Float, _ by: Plane, _ at: Vec3, _ vel: Vec3) {
        if p === player && (safe || post != nil) { return }
        let d = p.harm!, me = player
        // Farther away nobody sees them.
        if let me, distance(at, me.pos) < 500 { d.mark(inside, p.quat.inverse.act(vel - p.vel), raw > 2 ? 0.34 : 0.22, burnt: p === me) }
        var damage = raw * grip(p, by)
        if quick && !real && p.boss == nil && p !== me && by !== me && dice() < raw * even.lucky * 80 * hardship(p) / p.spec.hp { damage = p.spec.hp * 0.7 }
        if let boss = p.boss { return hit(boss, inside, damage, by) }
        if by === me && dice() < loadout.mods.incendiary { d.alight() }
        let before = d.worst
        fails(p, d.hit(inside, wing: wing, damage * (p === me ? toll : 1) / p.spec.hp), by)
        // Panels fly off as a part gets worse, before it goes altogether.
        let after = d.worst
        if (before > 0.7 && after <= 0.7) || (before > 0.45 && after <= 0.45) || (before > 0.2 && after <= 0.2) { effects.scrap(at, p.vel, 3) }
    }

    /// Hits between computer pilots count for less: the kills are for the player, and friends last longer.
    private func grip(_ p: Plane, _ by: Plane?) -> Float {
        guard let by, !real, p !== player, by !== player else { return 1 }
        if quick { return even.grip * hardship(p) }
        // In the campaign what is lost stays lost, so friends do fall.
        return by.side == BLUE ? 0.38 : stock != nil ? 0.8 : 0.28
    }
    /// Quick fights: the team that is losing holds out better, so that they last; 1 = no help.
    private func hardship(_ p: Plane) -> Float {
        if freeForAll { return 1 }
        let blue = Float(standing.blue) / Float(max(1, started.blue)), red = Float(standing.red) / Float(max(1, started.red))
        return clamp(p.side == RED ? red / max(0.05, blue) : blue / max(0.05, red), 0.4, 1)
    }

    // ---- Damage ----

    /// Damage by the rules of the arcade game.
    func hurt(_ p: Plane, _ damage: Float, _ by: Plane?) {
        if p.boss != nil { return } // only its parts count
        var damage = damage
        if p === player {
            if safe { return }
            damage *= toll
        }
        wound(p, damage * (damage < 1e4 ? grip(p, by) : 1), by)
    }
    /// Damage as it is.
    func wound(_ p: Plane, _ damage: Float, _ by: Plane?) {
        if !p.alive { return }
        p.hp -= damage
        if let by {
            p.lastHitBy = by
            p.lastHitTime = time
        }
        if p.hp <= 0 { down(p, crashed: false) }
    }

    func fails(_ p: Plane, _ what: Failure?, _ by: Plane?) {
        guard let what else { return }
        if case .off(let part) = what {
            breakOff(p, part)
            if part == .tipL || part == .tipR {
                // It can still fly without the tip.
                if p === player {
                    sound(.struck, p.pos)
                    announce(t("Wingtip gone"), 1.5)
                }
                return
            }
        }
        effects.explosion(p.pos, p.spec.length * 0.35, ground: false)
        wound(p, 1e5, by)
    }
    func breakOff(_ p: Plane, _ part: Section) {
        if p.harm.lost.contains(part) { return }
        p.harm.lose(part)
        debris.breakOff(p, part)
        switch part {
        case .wingL: p.spin = -1; p.fall = .spin
        case .wingR: p.spin = 1; p.fall = .spin
        case .tail: p.fall = .tumble
        default: break
        }
    }

    /// An aircraft is lost: shot down, or flown into the ground.
    func down(_ p: Plane, crashed: Bool) {
        if !p.alive { return }
        let kills = playerKills, bomber = isBomber(p), ace = p.ace
        p.state = crashed ? .gone : .falling
        p.pilot.target?.chasers -= 1
        if p.side == BLUE { losses.blue += 1 } else { losses.red += 1 }
        let mine = p === player, victim = "\(p.name) (\(p.spec.nick))"
        if let by = time - p.lastHitTime < 20 ? p.lastHitBy : nil {
            by.kills += 1
            let names = ["by": by.name, "victim": victim]
            if by === player {
                playerKills += 1
                news(rammed ? t("You rammed {victim}", names) : t("You shot down {victim}", names))
            } else if mine { news(rammed ? t("{by} rammed you", names) : t("{by} shot you down", names)) }
            else { news(rammed ? t("{by} rammed {victim}", names) : t("{by} shot down {victim}", names)) }
        } else if mine { news(rammed ? t("You collided with a friend") : t("You crashed")) }
        else { news(t(rammed ? "{victim} collided with a friend" : crashed ? "{victim} crashed" : "{victim} was shot down", ["victim": victim])) }
        if !crashed { effects.explosion(p.pos, min(6, p.spec.length * 0.4), ground: false) }
        sound(.boom, p.pos)
        if mine { happenings.append(.playerDown) }

        let byPlayer = playerKills > kills
        if let stock, p.side == BLUE, !strikers.contains(where: { $0 === p }) { self.stock = max(0, stock - 1) }
        crewAfter(p, crashed: crashed)
        if p.side == RED || (mine && lives <= 1 && post == nil) { lastDown = (p, time) }
        if mine && post != nil { p.state = .gone }
        if p.boss != nil {
            if byPlayer { felled.insert(p.spec.id) }
            if !p.airship { breakOff(p, dice() < 0.5 ? .wingL : .wingR) }
            let text = t("{name} destroyed", ["name": p.spec.nick])
            award((p.airship ? 3000 : 2000) * (byPlayer ? 1 : 0.5), text)
            announce(text, 4)
        }
        effects.scrap(p.pos, p.vel, bomber ? 16 : 9)
        if mine {
            lives = min(lives - 1, stock ?? .max)
            ownLosses += 1
            ice = 0
            if lives <= 0 && post == nil { finale = p }
            combo = 1
            return
        }
        if p.side != RED { return }
        effects.explosion(p.pos, bomber ? 17 : 9, ground: false)
        if !byPlayer { return }
        let me = player!, mods = loadout.mods
        if mods.leech > 0 && me.alive {
            me.hp = min(me.spec.hp, me.hp + mods.leech * me.spec.hp)
            me.harm.mend(mods.leech)
        }
        if p.boss != nil { return }
        let stopped = bomber && !p.pilot.bombed
        award((bomber ? (stopped ? 400 : 200) : ace ? 250 : 100) * Float(combo), (ace ? t("Ace") : stopped ? t("{name} stopped", ["name": p.spec.nick]) : p.spec.nick) + times)
        bestCombo = max(bestCombo, combo)
        combo = min(COMBO_MAX + mods.comboMax, combo + 1)
        comboLeft = COMBO_TIME + mods.combo
    }
    private var times: String { combo > 1 ? " ×\(combo)" : "" }

    func hit(_ b: Boss, _ at: Vec3, _ damage: Float, _ by: Plane) {
        let p = b.plane
        if !p.alive { return }
        p.lastHitBy = by
        p.lastHitTime = time
        let gone = b.hit(at, damage)
        p.hp = max(1, b.left * p.spec.hp)
        guard let gone else { return }
        loses(b, gone)
        if by === player { award(gone.kind == .gunner ? 100 : 300, t(gone.kind == .gunner ? "Gunner" : gone.kind == .engine ? "Engine" : "Gas cell")) }
        if b.working > 0 { return }
        p.hp = 0
        down(p, crashed: false)
    }
    private func loses(_ b: Boss, _ part: Boss.Part) {
        let p = b.plane, at = b.place(part)
        if part.kind == .gunner {
            p.silenced.insert(part.i)
            effects.explosion(at, 2.5, ground: false)
            return
        }
        sound(.boom, at)
        if part.kind == .engine {
            if part.i < p.harm.engines.count { p.harm.engines[part.i] = 0 }
            effects.explosion(at, 6, ground: false)
            effects.scrap(at, p.vel, 7)
            return
        }
        let r = p.spec.hull?.radius ?? 15
        for dx: Float in [-9, 0, 9] { effects.explosion(at + p.fwd * dx + UP * (r * 0.5), r * 1.1, ground: false) }
        effects.scrap(at, p.vel, 12)
        if p.alive { p.pilot.orders.altitude -= 18 } // less gas, less lift
    }

    func struckByMissile(_ prey: Prey, by: Plane, at: Vec3) {
        let mine = by === player
        guard case .plane(let p, _) = prey else {
            guard case .below(let q) = prey else { return }
            effects.explosion(at, 9, ground: true)
            sound(.boom, at)
            if mine { sound(.hit, at) }
            return damage(q, by.spec.id == .f4u ? 130 : 65, by)
        }
        if !p.alive { return }
        if let boss = p.boss {
            // A bit over half an engine or cell.
            hit(boss, p.quat.inverse.act(at - p.pos), boss.parts[0].max * 0.55, by)
            effects.scrap(at, p.vel, 6)
            sound(.boom, at)
            if mine { sound(.hit, at) }
            return
        }
        let power: Float = 150, side: Float = dice() < 0.5 ? 1 : -1
        if power >= p.hp && !isBomber(p) { breakOff(p, side > 0 ? .wingL : .wingR) } else {
            // Fragments: several hits around one engine or wing.
            let y = side * p.spec.span * (0.1 + dice() * 0.2)
            let way = p.quat.inverse.act(p.pos - by.pos).unit
            for i in 0..<5 {
                let spot = Vec3((dice() - 0.3) * 3, y + (dice() - 0.5) * 3, 0)
                fails(p, p.harm.hit(spot, wing: true, power * 0.16 / p.spec.hp), by)
                p.harm.mark(spot, way + Vec3(0, Float(i - 2) * 0.12, i % 2 == 0 ? -0.3 : 0.3), 0.7, burnt: false)
            }
        }
        effects.scrap(p.pos, p.vel, 6)
        sound(.boom, p.pos)
        if mine { sound(.hit, p.pos) }
        wound(p, power, by)
    }

    // ---- Smoke and fire ----

    /// Smoke by what is broken: black oil from engines, white petrol from tanks, and fire.
    func wear(_ p: Plane, _ dt: Float) {
        if let boss = p.boss { return wear(boss, dt) }
        // Less smoke from far away, so that there is always enough for what is near.
        let thin: Float = p !== player && distance_squared(p.pos, player.pos) > 900 * 900 ? 0.3 : 1
        let d = p.harm!, scale = min(2.4, p.spec.length / 7)
        if p.fuel != nil { rocket(p, dt) }
        func from(_ at: Vec3) -> Vec3 { p.quat.act(at) + p.pos }
        for (i, h) in d.engines.enumerated() where h < 0.65 { effects.trail(from(d.enginesAt[i]), p.vel, min(1, (0.75 - h) * 1.4), burning: false, scale, dt * thin) }
        if d.tank < 0.75 && dice() < dt * 60 * thin {
            effects.puff(from([-p.spec.length * 0.1, 0, -0.3]), p.vel * 0.2, size: 0.35 * scale, grow: 1.5, life: 1.1, color: [0.9, 0.92, 0.95], alpha: 0.35 * (1.2 - d.tank), drag: 1, spread: 0.15, speed: 0.6)
        }
        if p.state == .falling {
            effects.trail(from([p.spec.length * 0.2, 0, 0]), p.vel, 1, burning: true, scale * 1.4, dt * thin)
            for s in [Section.wingL, .wingR] where d.lost.contains(s) { effects.trail(from([0, (s == .wingL ? 1 : -1) * p.spec.span * 0.2, 0]), p.vel, 0.7, burning: true, scale, dt) }
            return
        }
        // A thin white trail from a broken wingtip.
        if !d.lost.isEmpty {
            for s in [Section.tipL, .tipR] where d.lost.contains(s) && dice() < dt * 40 * thin {
                effects.puff(from([0, (s == .tipL ? 1 : -1) * p.spec.span * 0.37, 0]), p.vel * 0.1, size: 0.3, grow: 0.9, life: 0.9, color: [0.9, 0.92, 0.95], alpha: 0.3, drag: 1, spread: 0.08, speed: 0.3)
            }
        }
        if !p.alive { return }
        // The player sees at a glance how bad it is.
        if p === player && p.damage > 0.45 { effects.trail(from(d.enginesAt.first ?? .zero), p.vel, (p.damage - 0.35) * 1.3, burning: false, scale, dt) }
        if d.burn(dt, rush: p.speed > p.spec.vmax * 1.2) {
            effects.trail(from(d.fireAt), p.vel, 0.8, burning: true, scale * 1.1, dt)
            wound(p, dt * (p === player ? 3 : p.spec.hp * 0.07), p.lastHitBy)
            if p.alive { p.lastHitTime = time - 1 } // the fire is still the attacker's work
        }
        if !p.alive { return }
        d.apply(time)
        if !d.dead { return }
        // The shot that stopped the engine counts for as long as the glide lasts. Computer pilots bail out after a while.
        if p.lastHitBy != nil { p.lastHitTime = time }
        let since = p.glidingSince ?? time
        p.glidingSince = since
        if p !== player && time - since > 7 { down(p, crashed: false) }
    }

    /// Rocket fighters: a white-hot tail for as long as the fuel lasts, then a glide home.
    private func rocket(_ p: Plane, _ dt: Float) {
        let left = (p.fuel ?? 0) - dt
        p.fuel = left
        if !p.alive { return }
        if left <= 0 {
            if p.harm.dry { return }
            p.harm.dry = true
            p.pilot.orders.leaving = true
            news(t("{name} ({type}) is out of fuel", ["name": p.name, "type": p.spec.nick]))
            return
        }
        let tail = p.pos - p.fwd * 3
        for _ in 0..<2 { effects.puff(tail - p.vel * (dice() * dt), p.vel * 0.7, size: 0.9, grow: -2, life: 0.28, color: [1, 0.8, 0.5], to: [1, 0.4, 0.15], alpha: 0.9, spread: 0.08, speed: 1) }
        if dice() < dt * 60 { effects.puff(tail - p.vel * (dice() * dt), size: 1.2, grow: 1.8, life: 3, color: [0.92, 0.92, 0.94], alpha: 0.42, drag: 1, spread: 0.2, speed: 0.5) }
    }

    /// Fire and smoke of a boss, and the end of it.
    private func wear(_ b: Boss, _ dt: Float) {
        let p = b.plane, airship = p.airship
        for part in b.vital {
            let at = b.place(part), k = part.hp / part.max
            if !airship {
                if k < 0.6 { effects.trail(at, p.vel, 1 - k, burning: k < 0.25, 2.2, dt) }
                continue
            }
            if k < 0.5 && k > 0 { effects.trail(at + UP * 12, p.vel, 0.6, burning: false, 5, dt) }
            if k > 0 { continue }
            if dice() < dt * (p.alive ? 45 : 60) { effects.puff(at + p.fwd * ((dice() - 0.5) * 26), p.vel, size: 15, grow: -7, life: 1.3, color: [1, 0.52, 0.12], to: [0.75, 0.12, 0.01], alpha: 0.6, rise: 16, spread: 9, speed: 4) }
            if dice() < dt * (p.alive ? 8 : 14) { effects.puff(at + UP * 12, p.vel * 0.4, size: 12, grow: 7, life: 5, color: [0.06, 0.055, 0.05], to: [0.22, 0.21, 0.2], alpha: 0.6, drag: 0.7, rise: 5, spread: 8, speed: 3) }
        }
        if p.alive {
            p.power = 0.55 + 0.45 * Float(b.working) / Float(b.vitals)
            return
        }
        // Falling: one thing after another blows up.
        b.burning += dt
        if dice() < dt * 2.2 {
            let at = p.pos + p.fwd * ((dice() - 0.5) * p.spec.length * 0.8) + p.left * ((dice() - 0.5) * p.spec.span * (airship ? 0.4 : 0.6))
            effects.explosion(at, airship ? 14 : 7, ground: false)
            sound(.boom, at)
        }
        if !airship { effects.trail(p.pos, p.vel, 1, burning: true, 5, dt) }
    }

    /// Realistic: aircraft that dive too fast lose their wings, and ammunition runs out.
    func strain(_ dt: Float) {
        for p in planes where p.alive && p.physical {
            let over = p.speed / p.spec.vne - 1
            if over > 0 && !(p === player && safe) {
                fails(p, p.harm.wound(p.id % 2 == 1 ? .wingL : .wingR, dt * (0.15 + over * 9)).map { .off($0) }, nil)
                if !p.alive { continue }
            }
            if p.spec.guns.isEmpty || p.ammo > 0 { continue }
            let until = p.rearmAt ?? time + REARM
            p.rearmAt = until
            if time < until { continue }
            p.rearmAt = nil
            p.ammo = Int(p.spec.ammo)
            if p === player { announce(t("Guns loaded again"), 1.5) }
        }
    }
    /// Realistic: seconds until the player's guns are loaded again; 0 = they have ammunition.
    var rearming: Float { real && player.ammo <= 0 && !player.spec.guns.isEmpty ? max(0, (player.rearmAt ?? time + REARM) - time) : 0 }

    // ---- Collisions ----

    /// Computer pilots turn away from whoever they are about to fly into; better ones see it earlier.
    func dodge(_ p: Plane) {
        if isBomber(p) { return }
        // Round the airships: not through where the hull will be in a second.
        for q in planes {
            guard let hull = q.spec.hull, q.alive, distance_squared(p.pos, q.pos) <= (hull.half + 220) * (hull.half + 220) else { continue }
            let at = q.quat.inverse.act((p.vel - q.vel) * 0.9 + p.pos - q.pos), a = hull.half + 22, r = hull.radius + 20
            if flatLength(at.x / a, flatLength(at.y, at.z) / r) > 1 { continue }
            let away = q.quat.act((at / Vec3(a * a, r * r, r * r)).unit)
            return steer(p, (p.fwd + away * 1.3).unit, 1, 4)
        }
        var soonest = 0.45 + 0.6 * p.pilot.orders.skill, from: Plane?
        for q in close.at(p.pos) where q !== p && q.alive {
            let x = q.pos - p.pos, u = q.vel - p.vel, closing = -dot(x, u), fast = length_squared(u)
            if closing <= 0 || fast < 25 { continue }
            let s = closing / fast
            if s >= soonest || (x + u * s).len > (p.spec.span + q.spec.span) * 0.5 + 3 { continue }
            soonest = s
            from = q
        }
        guard let from else { return }
        // Away from where the other one will pass; straight at each other, both break to their own right.
        var past = from.pos - p.pos + (from.vel - p.vel) * soonest
        if length_squared(past) < 4 { past = p.left }
        steer(p, (p.fwd - past.unit * 1.1).unit, 1, 4)
    }

    func collide(_ dt: Float) {
        for p in planes {
            if !p.alive || p.airship || (p === player && safe) || time - p.lastBump < 0.6 { continue }
            for q in close.at(p.pos) {
                if q.id <= p.id || !q.alive || (p.side == q.side && isBomber(p) && isBomber(q)) || (q === player && safe) || time - q.lastBump < 0.6 { continue }
                let room = (max(p.spec.span, p.spec.length) + max(q.spec.span, q.spec.length)) * 0.5 + 5
                if distance_squared(p.pos, q.pos) > room * room { continue }
                touch(p, q, dt)
                if !p.alive { break }
            }
        }
    }
    /// Each aircraft is two bars, wings and fuselage. Head-on they move over 3 m per step: look in between too.
    private func touch(_ p: Plane, _ q: Plane, _ dt: Float) {
        let looks = max(1, min(8, Int(((p.vel - q.vel).len * dt / 0.6).rounded(.up))))
        for i in (0..<looks).reversed() {
            let before = -dt * Float(i) / Float(looks), at = p.pos + p.vel * before, there = q.pos + q.vel * before
            for (a, b) in [(true, true), (true, false), (false, true), (false, false)] {
                let thick = (a ? 0.35 : p.spec.length * 0.06) + (b ? 0.35 : q.spec.length * 0.06)
                let near = barsApart(at, a ? p.left : p.fwd, (a ? p.spec.span : p.spec.length) / 2, there, b ? q.left : q.fwd, (b ? q.spec.span : q.spec.length) / 2)
                if near.apart <= thick { return crash(p, q, a, near.s, b, near.t) }
            }
        }
    }
    private func crash(_ p: Plane, _ q: Plane, _ a: Bool, _ s: Float, _ b: Bool, _ u: Float) {
        let speed = (p.vel - q.vel).len, at = p.pos + (a ? p.left : p.fwd) * s, away = (p.pos - q.pos).unit
        p.lastBump = time; q.lastBump = time
        effects.explosion(at, 2.5 + speed * 0.02, ground: false)
        effects.scrap(at, (p.vel + q.vel) * 0.5, 7)
        sound(.boom, at)
        let mine = p === player || q === player
        if mine { sound(.struck, at) }
        let foes = p.side != q.side || freeForAll
        rammed = true
        for (me, other, wing, along, sign) in [(p, q, a, s, Float(1)), (q, p, b, u, Float(-1))] {
            // A heavier aircraft suffers less.
            let share = speed / 170 * (0.75 + dice() * 0.5) * min(1, pow(other.spec.span / me.spec.span, 1.5))
            if me.boss == nil { knock(me, wing, along, share, foes ? other : nil) }
            if !me.alive { continue }
            me.pos += away * (sign * 1.2)
            me.deflect((me.fwd + away * (sign * 0.22)).unit, keep: 0.9)
        }
        rammed = false
        if mine && player.alive { bounced() }
    }
    /// A blow to a wing or to the fuselage, `along` metres to the left or forward; 1 = enough to tear it off.
    private func knock(_ p: Plane, _ wing: Bool, _ along: Float, _ share: Float, _ by: Plane?) {
        let d = p.harm!, span = p.spec.span
        let part: Section? = wing && abs(along) > span * 0.12 ? (along > 0 ? .wingL : .wingR) : !wing && along < -p.spec.length * 0.22 ? .tail : nil
        if let part {
            if d.lost.contains(part) { return }
            var what: Section? = part
            if part == .tail {
                d.tail = max(0, d.tail - share)
                if d.tail > 0 { what = nil }
            } else { what = d.wound(part, share, whole: share > 0.9 && abs(along) < span * 0.36) }
            fails(p, what.map { .off($0) }, by)
            if !p.alive { return }
        } else {
            if !d.engines.isEmpty { d.engines[0] = max(0, d.engines[0] - share) }
            if share > 0.9 { return fails(p, .off(dice() < 0.5 ? .wingL : .wingR), by) }
        }
        wound(p, share * 45 * (p === player ? toll * 1.5 : 1), by)
    }
    private func bounced() {
        happenings.append(.bounced)
        sound(.bounce, player.pos)
    }

    /// Flying into the airship: bounce off the hull, as off the ground.
    func touchHull(_ me: Plane, _ ship: Plane) {
        guard let hull = ship.spec.hull, ship.alive, me.alive else { return }
        let q = ship.quat, at = q.inverse.act(me.pos - ship.pos)
        let k = flatLength(at.x / (hull.half + 2), flatLength(at.y, at.z) / (hull.radius + 2))
        if k >= 1 { return }
        let r = hull.radius * hull.radius, normal = q.act((at / Vec3(hull.half * hull.half, r, r)).unit)
        me.pos = ship.pos + q.act(at / max(k, 0.05))
        let into = -dot(me.fwd, normal)
        if into > 0 { me.deflect((me.fwd + normal * (into * 1.5 + 0.12)).unit, keep: 1 - 0.4 * into) }
        if time - me.lastBounce < 0.5 { return }
        me.lastBounce = time
        sound(.struck, me.pos)
        bounced()
        hurt(me, (8 + 45 * max(0, into)) / toll, nil)
    }

    /// Aircraft bounce off the ground; it costs the player some airframe.
    func checkGround(_ p: Plane) {
        guard let g = ground(p.pos.x, p.pos.y) else { return }
        if !p.alive && p.boss != nil {
            if p.pos.z > g + (p.spec.hull.map { $0.radius * 0.7 } ?? 2) { return }
            for i in -3...3 { effects.explosion((p.pos + p.fwd * (Float(i) / 7 * p.spec.length)).with(z: g + 4), p.airship ? 26 : 16, ground: true) }
            sound(.bomb, p.pos)
            for k: Float in [-0.3, 0, 0.3] { blasts.append(((p.pos + p.fwd * (k * p.spec.length)).with(z: g), 24)) }
            p.state = .gone
            return
        }
        // Without an engine there is no bouncing off the ground.
        if !p.alive || p.harm.dead || p.real {
            if p.pos.z > g + 1.2 { return }
            p.pos.z = g + 0.5
            effects.explosion(p.pos, p.spec.length > 10 ? 14 : 7, ground: true)
            if g < 0.35 && effects.isSea(p.pos.x, p.pos.y) { sound(.splash, p.pos) } else { blasts.append((p.pos, clamp(p.spec.span * 1.1, 12, 24))) }
            let hull = distance_squared(p.pos, player.pos) < 2500 * 2500 ? wreck(of: p) : nil
            if p.alive { down(p, crashed: true) } else { sound(.boom, p.pos) }
            p.state = .gone
            if let hull { debris.wreck(p, hull: hull) }
            return
        }
        if p.fixed || p.pos.z > g + 2.5 { return }
        func h(_ dx: Float, _ dy: Float) -> Float { ground(p.pos.x + dx, p.pos.y + dy) ?? g }
        let wall = g - p.pos.z > 12 // flew into the side of a building
        var normal = Vec3(h(-8, 0) - h(8, 0), h(0, -8) - h(0, 8), wall ? 3 : 16)
        if wall && normal.flatLen < 2 { normal = (-p.fwd).with(z: 0.3) }
        normal = normal.unit
        if wall {
            p.pos -= p.vel * 0.08
            p.pos.z += 2
        } else { p.pos.z = g + 3 }
        let into = -dot(p.fwd, normal)
        if into > 0 { p.deflect((p.fwd + normal * (into * 1.5 + 0.12)).unit, keep: 1 - 0.4 * into) }
        if time - p.lastBounce < 0.5 { return }
        p.lastBounce = time
        for _ in 0..<6 { effects.dust(p.pos) }
        if p === player {
            sound(.struck, p.pos)
            bounced()
            hurt(p, (8 + 60 * max(0, into)) / toll, nil)
            // A scrape takes a wing or the belly with it.
            if p.alive { fails(p, p.harm.hit([0, (dice() - 0.5) * p.spec.span, -0.5], wing: true, 0.08 + 0.45 * max(0, into)), nil) }
        } else if !isBomber(p) { hurt(p, 4, nil) }
    }
    /// What is left of an aircraft that has come down: the fuselage, since everything else has broken off.
    private func wreck(of p: Plane) -> PlaneInstance {
        var out = PlaneInstance(id: -1000 - p.id, plane: p.spec.id, side: p.side, paint: p.paint, position: p.pos, orientation: p.quat, velocity: .zero)
        out.throttle = 0
        out.damage = 1
        out.hits = p.harm.hits; out.owner = p.id
        out.missing = [.wingL, .wingR, .tail]
        out.deadEngines = Set(p.harm.engines.indices)
        return out
    }

    // ---- Bombs ----

    /// One bomb, now.
    func dropOne(_ p: Plane, size: Float? = nil) { pendingDrops.append((time, p, size)) }
    /// A line of bombs centred on the target (the pilot lets go 130 m before it).
    func dropStick(_ p: Plane) {
        if p.side == BLUE { runs += 1 }
        let gap = 13 / p.speed, first = (130 - 6 * 13) / p.speed
        for i in 0..<12 { pendingDrops.append((time + max(0, first + Float(i) * gap), p, nil)) }
    }
    private func release(_ p: Plane, _ size: Float, scatter: Float, push: Vec3 = .zero) {
        let pos = p.pos - p.up * 1.2
        bombs.append(Bomb(pos: pos, was: pos, vel: p.vel + Vec3(dice.bell() * scatter, dice.bell() * scatter, 0) + push, size: size, by: p))
    }
    func dropPending() {
        if pendingDrops.isEmpty { return }
        var due: [(at: Float, plane: Plane, size: Float?)] = []
        pendingDrops.removeAll { d in
            if time < d.at { return false }
            due.append(d)
            return true
        }
        for d in due where d.plane.alive { release(d.plane, d.size ?? 15, scatter: d.size != nil ? 0.3 : 1.6) }
    }
    func fallBombs(_ dt: Float) {
        for i in bombs.indices.reversed() {
            bombs[i].was = bombs[i].pos
            bombs[i].vel.z -= G * dt
            bombs[i].pos += bombs[i].vel * dt
            var b = bombs[i]
            let g = ground(b.pos.x, b.pos.y)
            if b.pos.z > g ?? -100 { continue }
            bombs.remove(at: i)
            b.pos.z = g ?? 0
            effects.explosion(b.pos, b.size, ground: true)
            sound(.bomb, b.pos)
            blasts.append((b.pos, b.size > 20 ? 16 : 10))
            if effects.isSea(b.pos.x, b.pos.y) { sound(.splash, b.pos) }
            hitAssets(b)
            for q in targets where q.side != b.by.side {
                let c = cos(q.heading), s = sin(q.heading), dx = b.pos.x - q.pos.x, dy = b.pos.y - q.pos.y
                let d = flatLength(max(0, abs(dx * c + dy * s) - q.half.x), max(0, abs(-dx * s + dy * c) - q.half.y))
                if d < b.size { damage(q, 60 * (1 - d / b.size) + 8, b.by) }
            }
        }
    }
    private func hitAssets(_ b: Bomb) {
        let strike = rules.strike != nil
        if b.by.side == (strike ? RED : BLUE) { return }
        for a in assets where a.hp > 0 {
            let c = cos(a.heading), s = sin(a.heading), dx = b.pos.x - a.pos.x, dy = b.pos.y - a.pos.y
            let d = flatLength(max(0, abs(dx * c + dy * s) - a.half.x), max(0, abs(-dx * s + dy * c) - a.half.y))
            if d > 28 { continue }
            let load = (a.afloat ? 15 : 8) * (strike ? 0.65 : 1) * a.tough * (b.size > 20 ? 3 : 1) * pow(min(1, 3 / raidSize), 0.7)
            a.hp = max(0, a.hp - load * (1 - d / 36) * loadout.mods.assets)
            if a.hp > 0 { continue }
            effects.explosion(a.pos + UP * 6, 26, ground: true)
            let lost = a.afloat ? t("{name} has been sunk", ["name": a.name]) : t("{name} has been destroyed", ["name": t(a.name)])
            if strike { award(500, t(a.name)) }
            news(lost)
            announce(lost, 3)
        }
    }
    func damage(_ q: Target, _ amount: Float, _ by: Plane) {
        if q.hp <= 0 { return }
        q.hp -= amount
        if q.hp > 0 { return }
        let mine = by === player, name = t(q.name)
        if mine { playerGround += 1 }
        effects.explosion(q.pos + UP * 1.5, 8, ground: true)
        sound(.boom, q.pos)
        news(mine ? t("You destroyed: {name}", ["name": name]) : t("{by} destroyed: {name}", ["by": by.name, "name": name]))
        if !mine { return }
        award(q.points * Float(combo), name + times)
        if combo > 1 { comboLeft = COMBO_TIME + loadout.mods.combo } // keeps it alive, but only kills raise it
    }

    // ---- The player's missiles and bombs ----

    /// The lorry or gun that a bomb let go now would fall near, moving as it does.
    func bombTarget(_ p: Plane) -> Target? {
        var best: Target?, near: Float = 45
        for q in targets where q.side != p.side && q.hp > 0 {
            let off = bombMiss(p, q).len
            if off < near { near = off; best = q }
        }
        return best
    }
    /// From where the bomb would fall to where the target will be; horizontal.
    private func bombMiss(_ p: Plane, _ q: Target) -> Vec3 {
        let s = fallTime(p, q.pos.z)
        return (q.pos + q.vel * s - p.pos - p.vel * s).flat
    }
    func fireMissile(_ chosen: Plane?) {
        let me = player!
        if !me.alive || missiles <= 0 || magazine == 0 { return }
        missiles -= 1
        if rules.bombs != nil {
            // Bombs let go a little too soon or too late still hit.
            let help = real ? nil : bombTarget(me).map { bombMiss(me, $0) / max(0.5, fallTime(me, $0.pos.z)) }
            return release(me, 22, scatter: 0, push: help ?? .zero)
        }
        func part(_ p: Plane) -> Boss.Part? { p.boss?.facing(me.pos, me.fwd, vital: true) }
        let target = chosen.flatMap { canLock($0) ? $0 : nil } ?? lock
        if let q = groundLock { missilesInAir.fire(me, .below(q)) } else { missilesInAir.fire(me, target.map { .plane($0, part($0)) }) }
        if loadout.mods.salvo > 0 {
            // Double launch: the best other targets, for free.
            let more = planes.filter { $0 !== target && canLock($0) }.sorted { distance_squared($0.pos, me.pos) < distance_squared($1.pos, me.pos) }
            for p in more.prefix(loadout.mods.salvo) { missilesInAir.fire(me, .plane(p, part(p))) }
        }
        sound(.missile, me.pos)
    }
    func canLock(_ p: Plane) -> Bool {
        if !p.alive || p.side == BLUE { return false }
        let v = aimPoint(p) - player.pos, d = v.len
        if post != nil { return d < SHELL.reach && dot(v, player.fwd) / max(d, 1) > 0.97 }
        return d < LOCK_RANGE * loadout.mods.seeker * softened(choice.weather.seek) && dot(v, player.fwd) / max(d, 1) > LOCK_CONE
    }
}
