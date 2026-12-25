// What the squadron says over the radio (combat/src/radio.ts): watches the battle, and picks what matters now.
import Core
import Foundation
import simd

final class Radio {
    private struct Call { var who: String, text: String, rank: Int, until: Float }
    private struct Seen { var wave = 0, kills = 0, lives = 3, behind: Float = 0, standing = 0, hurt = false }
    private let shown: Float = 3.6 // s
    private let base = "Tibidabo" // the ground station
    /// How long before the same kind of call again, s.
    private let again: [String: Float] = ["tail": 11, "kill": 14, "lost": 9, "hurt": 25, "dive": 12, "near": 18, "low": 30]

    private(set) var caption: (who: String, text: String)?
    private var time: Float = 0, quiet: Float = 0, current = 0
    private var queue: [Call] = [], said: [String: Float] = [:], seen = Seen(), up: Set<Int> = []
    private let dice: Dice

    init(_ dice: Dice) { self.dice = dice }

    /// `text` is already translated.
    private func say(_ kind: String, _ text: String, _ rank: Int = 1, _ who: String? = nil) {
        if time - (said[kind] ?? -99) < again[kind] ?? 4 { return }
        said[kind] = time
        if rank > current + 1 { quiet = 0 } // urgent: cuts in
        queue.append(Call(who: who ?? base, text: text, rank: rank, until: time + 2.5 + Float(rank)))
    }
    private func any(_ list: String...) -> String { t(dice.pick(list)) }

    /// Where something is, as on a clock face; 12 is straight ahead.
    private func clock(_ me: Plane, _ at: Vec3) -> Int {
        let v = at - me.pos, a = atan2(me.fwd.x * v.y - me.fwd.y * v.x, me.fwd.x * v.x + me.fwd.y * v.y)
        return ((Int((-a / (2 * .pi) * 12).rounded()) + 11) % 12 + 12) % 12 + 1
    }

    func update(_ dt: Float, _ w: World) {
        time += dt
        quiet -= dt
        if quiet <= 0 {
            caption = nil
            current = 0
            if !queue.isEmpty {
                queue.removeAll { $0.until <= time }
                if let i = queue.indices.max(by: { queue[$0].rank < queue[$1].rank || (queue[$0].rank == queue[$1].rank && $0 > $1) }) {
                    let c = queue.remove(at: i)
                    caption = (c.who, c.text)
                    current = c.rank
                    quiet = shown
                }
            }
        }
        let me = w.player!
        let friends = w.planes.filter { $0.side == BLUE && $0 !== me && $0.alive }, friend = friends.isEmpty ? base : dice.pick(friends).name

        if w.wave != seen.wave && w.fighting {
            seen.wave = w.wave
            if !w.flyingBosses.isEmpty { say("boss", t("What is that thing? All guns on it!"), 4, friend) }
            else if let first = w.planes.first(where: { $0.alive && $0.side == RED && w.isBomber($0) && !$0.pilot.bombed }) {
                say("bombers", t(dice.pick(["Bombers, {clock} o’clock! Stop them!", "Bombers at your {clock} o’clock!"]), ["clock": clock(me, first.pos)]), 4)
            } else { say("wave", any("Here they come!", "Enemy fighters. Stay together!", "Contacts ahead. Good hunting!"), 2, friend) }
        }
        if !me.alive {
            seen.behind = 0
            return
        }
        // Someone on the tail with the guns on us.
        let hunted = w.planes.contains { p in
            if !p.alive || p.side == BLUE || p.pilot.target !== me || p.spec.guns.isEmpty { return false }
            let v = me.pos - p.pos, d = v.len
            return d < 480 && dot(v, p.fwd) > 0.96 * d && dot(v, me.fwd) > 0.4 * d
        }
        seen.behind = hunted ? seen.behind + dt : 0
        if seen.behind > 0.6 { say("tail", any("On your six! Break!", "Watch your tail!", "Behind you! Turn!"), 5, friend) }
        if w.divers { say("dive", any("Stuka going down!", "Dive bomber! Get it!"), 4, friend) }
        let standing = w.assets.reduce(0) { $0 + ($1.hp > 0 ? 1 : 0) }
        if standing < seen.standing && w.rules.strike == nil { say("asset", any("We have lost one! Protect the others!", "That one is gone. Do not let them through again!"), 4) }
        seen.standing = standing
        if w.playerKills > seen.kills { say("kill", w.combo >= 4 ? any("Unstoppable!", "What a streak!") : any("Good shot!", "Got one!", "That one is not going home!"), 1, friend) }
        seen.kills = w.playerKills
        for p in w.planes where p.side == BLUE && p !== me {
            if p.alive { up.insert(p.id) } else if up.remove(p.id) != nil && !w.quick { say("lost", t(dice.pick(["{name} is down!", "We have lost {name}!"]), ["name": p.name]), 2, friend) }
        }
        let hurt = me.damage > 0.65
        if hurt && !seen.hurt { say("hurt", any("You are trailing smoke. Be careful!", "You are badly hit. Keep your distance!"), 3, friend) }
        seen.hurt = hurt
        if w.lives < seen.lives && w.lives == 1 { say("last", t("That is our last aircraft. Bring it back!"), 4) }
        seen.lives = w.lives
    }

    /// The wave is over.
    func cleared(_ w: World) {
        queue = []
        say("cleared", any("Sky is clear. Well done!", "That was the last one!", "All down. Regroup!"), 3, w.planes.first { $0.side == BLUE && $0 !== w.player && $0.alive }?.name)
    }
}
