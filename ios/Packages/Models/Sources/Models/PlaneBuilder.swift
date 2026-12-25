// Builds an aircraft from its shape and the layout of its paint (combat/src/planes/coded.ts).
import Core
import Foundation
import simd

/// Control surfaces are behind this fraction of the chord; wings break at CUT and TIP of the semi-span.
private let HINGE: Float = 0.72, CUT: Float = 0.42, TIP: Float = 0.74

struct PlaneBuilder {
    private enum Look { case plan, body, side, plain }
    let shape: Shape, livery: Livery
    /// Of the finer things: bombers have several engines, and are seen from further off.
    private let rich: Bool

    private let body = Piece(ownMetal: true)
    private let wings: [Piece] = [Piece(section: .wingL), Piece(section: .wingR)], tips: [Piece] = [Piece(section: .tipL), Piece(section: .tipR)], tail = Piece(section: .tail)
    private var moving: [Piece] = []
    private(set) var eye = Vec3.zero, exhausts: [Vec3] = []

    /// `standing`: without the gunners' barrels, which would stick in the ground.
    init(_ shape: Shape, _ livery: Livery, standing: Bool = false) {
        self.shape = shape; self.livery = livery
        rich = shape.engines.count < 3
        buildHulls()
        for w in shape.wings { wing(w, aileron: w.ailerons, elevator: false) }
        if let t = shape.tailplane { wing(t, aileron: nil, elevator: true) }
        buildFin()
        for (i, e) in shape.engines.enumerated() { engine(e, i) }
        exhausts += otherSide
        buildGear()
        buildGuns(barrels: !standing)
        buildRigging()
        buildCockpit()
        eye = V(shape.cockpit.x + 0.05, 0, shape.cockpit.z + shape.cockpit.height * 0.85)
    }

    var pieces: [Piece] { [body] + wings + tips + [tail] + moving }
    var parts: [ModelPart] { pieces.flatMap(\.parts) }

    /// Standing on the ground, in one piece; the origin is on the ground.
    var parked: [ModelPart] {
        let all = Piece(ownMetal: true)
        for p in pieces { if case .propellerDisc = p.motion { continue }; all.absorb(p) }
        if shape.wheels == nil {
            // The game never shows the undercarriage of the others: simple legs, so that they don't float.
            let w = shape.wings[0], span = shape.id.spec.span, y = max(0.9, span * 0.09), r = max(0.32, span * 0.022), foot = foot
            func leg(_ x: Float, _ y: Float, _ from: Float) {
                add(all, .rod(V(x - 0.1, y, from), V(x, y, foot.z + r), 0.12), .metal)
                add(all, Mesh.torus(r * 0.7, r * 0.3, 16, 6).turned(.pi / 2, V(1, 0, 0)).moved(V(x, y + 0.1, foot.z + r)), .dark)
                add(all, Mesh.drum(r * 0.6, r * 0.6, r * 0.3, 10).turned(.pi / 2, V(0, 0, 1)).moved(V(x, y + 0.1 - r * 0.15, foot.z + r)), .metal)
            }
            leg(foot.x, y, w.z); leg(foot.x, -y, w.z)
            if shape.noseWheel == true { let x = shape.fuselage.last!.x * 0.6; leg(x, 0, shape.skin(at: x, top: false) + 0.1) }
        }
        stand(all)
        return all.parts
    }
    var parkedFar: [ModelPart] {
        let far = PlaneBuilder.far(shape, livery)
        stand(far)
        return far.parts
    }
    /// Where the main wheels touch the ground.
    private var foot: Vec3 {
        if let w = shape.wheels { return V(w.at.x, 0, w.at.z - w.radius) }
        // Long enough for the propellers and the gondolas.
        let w = shape.wings[0], low = (shape.bodies ?? []).flatMap(\.sections).map { $0.bottom - $0.z + 0.7 }, clear = (shape.engines.map { $0.prop - $0.at.z } + low).max() ?? 0
        return V(w.x - w.chord * (shape.noseWheel == true ? 0.5 : 0.12), 0, -max(1.65, shape.id.spec.span * 0.09, clear + 0.2))
    }
    /// Turns it until the main wheels and what is lowest behind them, usually the tail wheel, touch the ground; level with a nose wheel or a row of them.
    private func stand(_ p: Piece) {
        let main = foot, level = shape.noseWheel == true || (shape.wheels?.row ?? 1) > 1
        let angle = level ? 0 : simd_clamp(p.lean(main), 0, 0.34), q = Quat(angle: -angle, axis: V(0, 1, 0))
        p.transform(q, V(0, 0, -q.act(main).z))
    }

    // MARK: Adding

    private func add(_ on: Piece, _ m: Mesh, _ s: Swatch) { on.add(m, on.ownMetal && (s == .metal || s == .steel) ? .metal : .paint, at: Livery.uv(s)) }
    private func paint(_ on: Piece, _ m: Mesh, _ look: Look = .body) {
        on.add(m, .paint) { p in
            let n = cross(p.1 - p.0, p.2 - p.0), up = n.z >= 0, view: Livery.View
            // Faces that look ahead or back, such as the lip of a cowling, too: from above they would be a single line.
            if look == .plain { view = up ? .plainTop : .plainBottom } else if look == .side || (look == .body && (abs(n.y) > abs(n.z) * 0.8 || abs(n.x) > 0.65 * length(n))) { view = .side } else { view = up ? .top : .bottom }
            return (livery.uv(view, p.0), livery.uv(view, p.1), livery.uv(view, p.2))
        }
    }
    private func glass(_ on: Piece, _ m: Mesh) { on.add(m, .glass, at: .zero) }
    private func glow(_ on: Piece, _ m: Mesh) { on.add(m, .glow, at: .zero) }

    // MARK: Fuselage

    /// More sections between those of the drawing, along a smooth curve.
    static func smooth(_ s: [Ring], _ steps: Int) -> [Ring] {
        var out: [Ring] = []
        let n = s.count, v = s.map { SIMD4($0.w, $0.top, $0.bottom, $0.z) }
        for i in 0..<n - 1 {
            let a = max(0, i - 1), d = min(n - 1, i + 2), h = s[i + 1].x - s[i].x
            // Slopes per metre, so unevenly spaced sections don't overshoot.
            let m1 = (v[i + 1] - v[a]) / (s[i + 1].x - s[a].x), m2 = (v[d] - v[i]) / (s[d].x - s[i].x)
            for k in 0..<steps {
                let t = Float(k) / Float(steps), t2 = t * t, t3 = t2 * t
                let p1 = v[i] * (2 * t3 - 3 * t2 + 1), p2 = v[i + 1] * (3 * t2 - 2 * t3), q1 = m1 * (h * (t3 - 2 * t2 + t)), q2 = m2 * (h * (t3 - t2)), q = p1 + q1 + p2 + q2
                out.append(Ring(x: s[i].x + h * t, w: max(0.02, q[0]), top: max(0.03, q[1]), bottom: max(0.03, q[2]), z: q[3]))
            }
        }
        return out + [s[n - 1]]
    }
    static func hull(_ rings: [Ring], _ boxiness: Float, _ y: Float, _ n: Int) -> Mesh {
        let e = 2 / boxiness
        func power(_ t: Float) -> Float { t < 0 ? -pow(-t, e) : pow(t, e) }
        return Loft(rings.map { r in (0..<n).map { j in
            // Half a step round: a flat side is then flat, and no corner is right on top.
            let a = (Float(j) + 0.5) / Float(n) * tau, s = sin(a)
            return V(r.x, y + r.w * power(cos(a)), r.z + (s >= 0 ? r.top : r.bottom) * power(s))
        } }).closed
    }
    private mutating func buildHulls() {
        paint(body, PlaneBuilder.hull(PlaneBuilder.smooth(shape.fuselage, 3), shape.boxiness, 0, 32))
        for b in shape.bodies ?? [] { for y in b.y != 0 ? [b.y, -b.y] : [0] {
            paint(body, PlaneBuilder.hull(PlaneBuilder.smooth(b.sections, 3), shape.boxiness, y, 20))
            guard b.intake == true, let r = b.sections.last else { continue }
            add(body, Mesh.disc(1, 16).scaled(V(1, r.w * 0.84, (r.top + r.bottom) / 2 * 0.8)).moved(V(r.x + 0.012, y, r.z + (r.top - r.bottom) / 2)), .dark)
        } }
    }

    // MARK: Wings and tail

    private static func surface(_ st: [Shape.Wing.Station], _ foil: [Vec2], _ place: (Float, Float, Float) -> Vec3) -> Loft {
        Loft(st.map { s in foil.map { place(s.le - $0.x * s.chord, s.s, s.off + $0.y * s.chord * s.thick) } })
    }

    private mutating func wing(_ w: Shape.Wing, aileron: Vec2?, elevator: Bool) {
        let camber: Float = elevator ? 0 : 0.02, n = elevator ? 8 : 12
        let full = airfoil(camber, 0.4, w.thickness, 0, 1, n), front = airfoil(camber, 0.4, w.thickness, 0, HINGE, n - 2), rear = airfoil(camber, 0.4, w.thickness, HINGE, 1, 3)
        let control = elevator ? Vec2(0.08, 0.86) : aileron, look: Look = w.plain == true ? .plain : .plan
        let first = w.stations[0][0]
        var cuts = Set(w.stations.map { $0[0] })
        if let control { cuts.formUnion([control[0], control[1]]) }
        if !elevator { cuts.formUnion([CUT, TIP]) }
        let sorted = cuts.sorted()

        for k in 0..<2 {
            let side: Float = k == 0 ? 1 : -1
            func run(_ a: Float, _ b: Float) -> [Shape.Wing.Station] { sorted.filter { $0 >= a && $0 <= b }.map { w.at(side, $0) } }
            func stretch(_ on: Piece, _ a: Float, _ b: Float, _ foil: [Vec2]) {
                let r = run(a, b)
                guard b > a, r.count > 1 else { return }
                let l = PlaneBuilder.surface(r, foil) { V($0, $1, $2) }
                paint(on, l.side, look)
                // Where it breaks, one sees the inside.
                func end(_ m: Mesh, _ f: Float) {
                    if f == 0 { return } // in the fuselage
                    if !elevator && (f == CUT || f == TIP) { add(on, m, .inside) } else { paint(on, m, look) }
                }
                end(l.start, max(a, first)); end(l.end, b)
            }
            func skin(_ a: Float, _ b: Float, _ foil: [Vec2]) {
                if elevator { stretch(tail, a, b, foil); return }
                stretch(body, a, min(b, CUT), foil); stretch(wings[k], max(a, CUT), min(b, TIP), foil); stretch(tips[k], max(a, TIP), b, foil)
            }
            if !elevator, w.plain != true { stubs(w, k, side) }
            guard let control else { skin(0, 1, full); continue }
            skin(0, control[0], full); skin(control[0], control[1], front); skin(control[1], 1, full)
            let halves: [(Float, Float, Section)] = elevator ? [(control[0], control[1], .tail)] : [(control[0], min(control[1], TIP), k == 0 ? .wingL : .wingR), (max(control[0], TIP), control[1], k == 0 ? .tipL : .tipR)]
            for (a, b, section) in halves where b > a {
                let r = run(a, b)
                guard r.count > 1 else { continue }
                func hinge(_ s: Shape.Wing.Station) -> Vec3 { V(s.le - HINGE * s.chord, s.s, s.off) }
                let p = hinge(w.at(side, a)), q = hinge(w.at(side, b))
                // Along the hinge, always towards the left wing.
                let part = Piece(motion: elevator ? .elevator : k == 0 ? .aileronL : .aileronR, section: section, pivot: (p + q) / 2, axis: normalize(q - p) * side, maxAngle: (elevator ? 20 : -18 * side) * .pi / 180)
                paint(part, PlaneBuilder.surface(r, rear) { V($0, $1, $2) }.closed, look)
                moving.append(part)
            }
        }
    }
    /// Ends of the spars, hidden until the wing breaks.
    private mutating func stubs(_ w: Shape.Wing, _ k: Int, _ side: Float) {
        for (f, on) in [(CUT, 0), (TIP, 1)] { for (u, l) in [(Float(0.24), Float(0.05)), (0.5, 0.035)] {
            let a = w.at(side, f), b = w.at(side, f + l), z = w.thickness * 0.3
            func at(_ s: Shape.Wing.Station) -> Vec3 { V(s.le - u * s.chord, s.s, s.off + s.chord * 0.018) }
            let rod = Mesh.rod(at(a), at(b), a.chord * z, flat: 0.6, 4)
            if on == 0 { add(body, rod, .metal) } else { add(wings[k], rod, .metal) }
        } }
    }

    private mutating func buildFin() {
        let f = shape.fin
        func at(_ k: Float, _ c: Float = 1) -> Shape.Wing.Station {
            .init(s: f.z + f.height * k, le: f.x - f.sweep * pow(max(0, k), 1.3) - (1 - c) * f.tipChord / 2, chord: (f.chord + (f.tipChord - f.chord) * k) * c, off: 0, thick: k >= 1 ? 0.5 : 1)
        }
        let up = [at(-0.12), at(0.2), at(0.5), at(0.8), at(0.94, 0.88), at(1, 0.6)], fixed = airfoil(0, 0.3, 0.09, 0, 0.55, 7), rear = airfoil(0, 0.3, 0.09, 0.55, 1, 3)
        // The part below is the same upside down.
        let down = f.below.map { below in up.map { s in var q = s; q.s = f.z - (s.s - f.z) * below / f.height; return q }.reversed() as [Shape.Wing.Station] }
        for y in f.y.map({ [$0, -$0] }) ?? [0] {
            func hinge(_ s: Shape.Wing.Station) -> Vec3 { V(s.le - 0.55 * s.chord, y, s.s) }
            let rudder = Piece(motion: .rudder, section: .tail, pivot: hinge(at(0.5)), axis: normalize(hinge(at(0.8)) - hinge(at(0.2))), maxAngle: 22 * .pi / 180)
            if f.below != nil { rudder.axis = V(0, 0, 1) }
            for st in [up] + (down.map { [$0] } ?? []) {
                paint(tail, PlaneBuilder.surface(st, fixed) { V($0, y + $2, $1) }.closed, .side)
                paint(rudder, PlaneBuilder.surface(st, rear) { V($0, y + $2, $1) }.closed, .side)
            }
            moving.append(rudder)
        }
    }

    // MARK: Engines

    private var otherSide: [Vec3] = []
    private mutating func engine(_ en: Shape.Engine, _ i: Int) {
        let c = en.at, x = c.x, y = c.y, z = c.z, r = en.radius, l = en.length, at = V(0, y, z), n = rich ? 24 : 18
        if en.jet {
            paint(body, .lathe([(x - l * 0.86, r * 0.66), (x - l * 0.6, r * 0.94), (x - l * 0.3, r), (x - 0.35, r * 0.88), (x - 0.04, r * 0.72), (x, r * 0.66), (x - 0.06, r * 0.6)], at: at, n))
            add(body, .lathe([(x - 0.06, r * 0.6), (x - 0.7, r * 0.58), (x - 0.72, 0.02)], at: at, n), .dark)
            add(body, .lathe([(x - 0.7, 0.17), (x - 0.5, 0.17), (x - 0.2, 0.13), (x - 0.02, 0.01)], at: at, 14), .steel)
            add(body, .lathe([(x - l, r * 0.5), (x - l * 0.93, r * 0.6), (x - l * 0.86, r * 0.66)], at: at, n), .steel)
            add(body, .lathe([(x - l * 0.86, r * 0.5), (x - l, r * 0.5)], at: at, n), .dark)
            add(body, .lathe([(x - l - 0.28, 0.01), (x - l * 0.95, 0.16), (x - l * 0.86, 0.18)], at: at, 14), .steel)
            glow(body, .lathe([(x - l * 0.88, 0.17), (x - l * 0.88, r * 0.5)], at: at, n))
            exhausts.append(V(x - l, y, z))
            return
        }
        if en.rocket {
            add(body, .lathe([(x + 0.25, r * 0.5), (x - 0.12, r * 0.86), (x - 0.1, r), (x + 0.3, r * 1.02)], at: at, n), .steel)
            glow(body, .lathe([(x + 0.22, 0.005), (x + 0.2, r * 0.6)], at: at, n))
            exhausts.append(V(x - 0.1, y, z))
            return
        }
        if en.radial {
            // Cowling open at the front, with the engine inside.
            let nose = x - 0.18
            paint(body, .lathe([(nose - l, r * 0.86), (nose - l * 0.75, r * 0.99), (nose - l * 0.3, r), (nose - 0.06, r * 0.93), (nose, r * 0.8), (nose - 0.05, r * 0.72)], at: at, rich ? 32 : 22))
            add(body, .lathe([(nose - 0.05, r * 0.72), (nose - 0.24, r * 0.9), (nose - 0.2, 0.01)], at: at, n), .dark)
            for k in 0..<9 {
                let a = Float(k) / 9 * tau, b = a + 0.3
                func ring(_ a: Float, _ q: Float, _ px: Float) -> Vec3 { V(px, y + cos(a) * r * q, z + sin(a) * r * q) }
                add(body, .rod(ring(a, 0.2, nose - 0.14), ring(a, 0.74, nose - 0.14), r * 0.2, rich ? 7 : 5), .metal)
                if rich {
                    for j in 0..<4 { let q = 0.38 + Float(j) * 0.09; add(body, .rod(ring(a, q, nose - 0.14), ring(a, q + 0.02, nose - 0.14), r * 0.29, 7), .metal) } // cooling fins
                    add(body, .rod(ring(a, 0.22, nose - 0.05), ring(a, 0.72, nose - 0.07), 0.018, 3), .steel) // pushrod
                }
                add(body, .rod(ring(b, 0.86, nose - l + 0.05), ring(b, 0.92, nose - l - 0.14), 0.085), .metal) // exhaust
            }
            add(body, .lathe([(nose - 0.18, r * 0.24), (nose - 0.05, r * 0.2), (nose + 0.02, r * 0.1), (nose + 0.02, 0.001)], at: at, 14), .steel)
            if l > 2 { paint(body, .lathe([(nose - l - 1.3, 0.05), (nose - l, r * 0.86)], at: at, n)) }
            exhausts.append(V(nose - l - 0.14, y, z - r * 0.92))
        } else if r > 0 {
            paint(body, .lathe([(x - l - 1.6, 0.04), (x - l, r * 0.8), (x - l * 0.6, r), (x - 0.7, r * 0.95), (x - 0.12, r * 0.5), (x - 0.12, 0.01)], at: at, n))
            add(body, .box(1.1, r * 1.1, 0.4, at: V(x - 1.3, y, z - r * 0.95)), .dark)
            exhausts.append(V(x - l * 0.55, y + r, z + 0.05)); otherSide.append(V(x - l * 0.55, y - r, z + 0.05))
        } else {
            if let ring = en.ring { add(body, .lathe([(x - 0.19, ring), (x - 0.18, 0.01)], at: at, n), .dark) }
            var first: Float? = x - 0.72
            switch en.exhaust { case .usual: break; case .none: first = nil; case .at(let q): first = q }
            if let first {
                for side: Float in [1, -1] { for k in 0..<6 {
                    let ex = first - Float(k) * 0.2, w = shape.width(at: ex)
                    add(body, .rod(V(ex, side * (w - 0.05), z + 0.14), V(ex - 0.13, side * (w + 0.075), z + 0.12), 0.075), .metal)
                } }
                let w = shape.width(at: first - 0.5) + 0.08
                exhausts.append(V(first - 0.6, w, z + 0.12)); otherSide.append(V(first - 0.6, -w, z + 0.12))
            } else { exhausts.append(V(x - 1.8, y, z + 0.4)) }
        }

        let prop = Piece(motion: .propeller(i), pivot: c)
        let cone: [(Float, Float)] = [(-0.14, 0.001), (-0.14, r > 0 ? 0.14 : 0.26), (0.02, r > 0 ? 0.135 : 0.245), (0.15, r > 0 ? 0.11 : 0.19), (0.26, r > 0 ? 0.06 : 0.11), (r > 0 ? 0.28 : 0.36, 0.005)]
        // Backwards for a pusher, in the order that keeps the outside out.
        add(prop, .lathe(en.pusher ? cone.reversed().map { (x - $0.0 * 1.4, $0.1) } : cone.map { (x + $0.0, $0.1) }, at: at, rich ? 18 : 12), r > 0 ? .steel : .yellow)
        let foil = airfoil(0.03, 0.4, 0.12, 0, 1, rich ? 5 : 4), steps = rich ? 10 : 7
        for b in 0..<en.blades {
            let angle = Float(b) / Float(en.blades) * tau, ca = cos(angle), sa = sin(angle)
            func section(_ t: Float) -> [Vec3] {
                let rad = en.prop * (0.08 + 0.92 * t), chord = en.prop * 0.15 * (0.75 + t * 0.7 - t * t * 1.05), tw = (48 - 30 * t) * .pi / 180
                return foil.map { f in
                    let cx = (0.4 - f.x) * chord, cz = f.y * chord, across = cx * cos(tw) - cz * sin(tw), along = cx * sin(tw) + cz * cos(tw)
                    return V(x + along, y + rad * ca - across * sa, z + rad * sa + across * ca)
                }
            }
            let yellow: Float = 0.917
            add(prop, Loft((0..<steps).map { section(Float($0) / Float(steps - 1) * yellow) }).closed, .dark)
            add(prop, Loft([section(yellow), section(1)]).closed, .yellow)
        }
        moving.append(prop)
        moving.append(PlaneBuilder.disc(i, c, en.prop))
    }
    static func disc(_ i: Int, _ c: Vec3, _ radius: Float) -> Piece {
        let d = Piece(motion: .propellerDisc(i), pivot: c)
        d.add(Mesh.disc(radius, 40).moved(c).twoSided, .glass, at: .zero)
        return d
    }

    // MARK: Undercarriage, guns and wires

    /// The piece that has the wing at y.
    private func at(_ y: Float) -> Piece {
        let s = shape.wings[0].semispan, k = y > 0 ? 0 : 1
        return abs(y) > TIP * s ? tips[k] : abs(y) > CUT * s ? wings[k] : body
    }

    private mutating func buildGear() {
        for side: Float in [1, -1] {
            let m = V(1, side, 1)
            for s in shape.struts { add(at(min(s.from.y, s.to.y) * side), .rod(s.from * m, s.to * m, s.width, flat: 0.4, 6), .metal) }
            guard let w = shape.wheels else { continue }
            for k in 0..<(w.row ?? 1) {
                let c = (w.at - V(Float(k) * w.radius * 2.15, 0, 0)) * m, r = w.radius
                add(body, Mesh.torus(r * 0.76, r * 0.24, rich ? 20 : 14, rich ? 7 : 5).turned(.pi / 2, V(1, 0, 0)).moved(c), .dark)
                add(body, Mesh.drum(r * 0.62, r * 0.62, r * 0.3, 14).turned(.pi / 2, V(0, 0, 1)).moved(c - V(0, r * 0.15, 0)), .metal)
                if w.spat { paint(body, .ball(V(r * 1.55, r * 0.42, r * 0.95), at: c + V(-r * 0.25, 0, r * 0.3), 16, 9), .plain) }
            }
        }
        if shape.noseWheel != true, shape.wings.count == 1 || shape.wheels != nil {
            let f = shape.fuselage[1]
            add(body, Mesh.drum(0.11, 0.11, 0.07, 10).turned(.pi / 2, V(0, 0, 1)).moved(V(f.x, -0.035, f.z - f.bottom - 0.12)), .dark)
        }
    }

    private mutating func buildGuns(barrels: Bool) {
        let spec = shape.id.spec
        for g in spec.guns {
            add(at(g.at.y), .rod(g.at - V(0.75, 0, 0), g.at, 0.05), .metal)
            add(at(g.at.y), .rod(g.at - V(0.1, 0, 0), g.at + V(0.02, 0, 0), 0.066), .dark)
        }
        for t in spec.turrets {
            var p = t.at
            let d = normalize(t.dir), r: Float = spec.span < 18 ? 0.26 : 0.5
            if abs(d.z) > 0.3 { p.z = shape.skin(at: p.x, top: d.z > 0) + (d.z > 0 ? 0.04 : -0.04) } // half sunk into the skin
            glass(body, .ball(V(r, r, r), at: p, 12, 7))
            add(body, Mesh.torus(r, 0.03, 16, 3).moved(p), .metal)
            add(body, .ball(V(0.14, 0.14, 0.14), at: p, 7, 4), .leather)
            for k: Float in barrels ? [0.1, -0.1] : [] { add(body, .rod(p + V(0, k, 0), p + d * 1.15 + V(0, k, 0), 0.045), .metal) }
        }
    }

    private mutating func buildRigging() {
        let ck = shape.cockpit, f = shape.fin
        if f.hidden != true {
            let mast = V(ck.x - ck.length * 0.75, 0, ck.z + ck.height + 0.42)
            add(body, .rod(V(mast.x + 0.04, 0, ck.z - 0.1), mast, 0.05, flat: 0.6), .metal)
            add(tail, .rod(mast, V(f.x - f.sweep - 0.05, f.y ?? 0, f.z + f.height - 0.04), 0.012, 3), .dark)
        }
        for k in 0..<2 {
            let side: Float = k == 0 ? 1 : -1, w = shape.wings[0], t = w.at(side, 0.97)
            add(tips[k], .ball(V(0.08, 0.05, 0.05), at: V(t.le - 0.02, t.s, t.off), 8, 5), .steel)
            if k == 0 { let p = w.at(1, 0.8), a = V(p.le - 0.1, p.s, p.off - 0.03); add(tips[0], .rod(a, a + V(0.55, 0, 0), 0.028), .steel) } // pitot tube
            guard shape.wings.count > 1 else { continue }
            // Bracing wires.
            let up = shape.wings[0], low = shape.wings[1]
            for (k0, k1) in [(Float(0.14), Float(0.62)), (0.62, 0.14)] { for dx: Float in [0.25, 0.6] {
                let a = low.at(side, k0), b = up.at(side, k1 * low.semispan / up.semispan)
                add(body, .rod(V(a.le - dx * a.chord, a.s, a.off + 0.03), V(b.le - dx * b.chord, b.s, b.off - 0.03), 0.014, 3), .steel)
            } }
        }
    }

    // MARK: Cockpit

    /// Head with helmet and goggles, shoulders and a scarf.
    private mutating func pilot(_ x: Float, _ z: Float) {
        add(body, .ball(V(0.125, 0.11, 0.135), at: V(x, 0, z), 14, 9), .leather)
        for s: Float in [1, -1] { add(body, .ball(V(0.021, 0.042, 0.034), at: V(x + 0.112, s * 0.045, z + 0.025), 8, 5), .steel) }
        add(body, Mesh.torus(0.119, 0.014, 16, 4).scaled(V(1, 0.9, 1)).moved(V(x, 0, z + 0.028)), .dark)
        add(body, .ball(V(0.15, 0.245, 0.15), at: V(x - 0.03, 0, z - 0.24), 12, 7), .leather)
        add(body, Mesh.torus(0.085, 0.035, 12, 6).moved(V(x, 0, z - 0.12)), .yellow)
    }
    private func plate(_ length: Float, _ width: Float, _ at: Vec3, _ n: Int) -> Mesh {
        Mesh.extrude((0..<n).map { let a = Float($0) / Float(n) * tau; return [cos(a) * length, sin(a) * width] }, 0.05).moved(at - V(0, 0, 0.025))
    }

    private mutating func buildCockpit() {
        let c = shape.cockpit
        if c.open {
            add(body, plate(c.length / 2, c.width, V(c.x, 0, c.z + 0.03), 16), .dark)
            pilot(c.x - 0.08, c.z + 0.2)
            add(body, Mesh.torus(1, 0.075, 24, 6).scaled(V(c.length / 2, c.width, 0.5)).moved(V(c.x, 0, c.z + 0.05)), .leather) // padded rim
            add(body, .ball(V(0.26, 0.13, 0.17), at: V(c.x - c.length * 0.62, 0, c.z + 0.1), 12, 7), .leather) // headrest
            // Windscreen: three panes, seen from both sides.
            let x = c.x + c.length * 0.52, h = c.height, w = c.width
            let low = [V(x - 0.12, w * 1.05, c.z), V(x + 0.16, w * 0.6, c.z), V(x + 0.16, -w * 0.6, c.z), V(x - 0.12, -w * 1.05, c.z)]
            let high = [V(x - 0.16, w * 0.85, c.z + h * 0.75), V(x, w * 0.5, c.z + h), V(x, -w * 0.5, c.z + h), V(x - 0.16, -w * 0.85, c.z + h * 0.75)]
            var m = Mesh(low + high)
            m.crease = 0.1
            for i in 0..<3 { m.tri(i, i + 4, i + 1); m.tri(i + 1, i + 4, i + 5) }
            glass(body, m.twoSided)
            for i in 0..<3 { add(body, .rod(high[i], high[i + 1], 0.02, 4), .metal) }
            for i in 1..<3 { add(body, .rod(low[i], high[i], 0.02, 4), .metal) }
        } else {
            // Framed canopy: a flattened half-cylinder with sloping ends.
            let M = 15
            func arch(_ x: Float, _ k: Float) -> [Vec3] { (0..<M).map { let a = Float($0) / Float(M - 1) * .pi; return V(x, cos(a) * c.width * (0.75 + 0.25 * k), c.z + pow(max(0, sin(a)), 0.7) * c.height * k) } }
            let x0 = c.x - c.length / 2, L = c.length, bubble = c.bubble == true
            // Fraction of the length, and of the height.
            let framed: [Vec2] = [[0, 0.12], [0.16, 0.6], [0.32, 0.92], [0.5, 1], [0.68, 0.98], [1, 0.1]]
            let clear: [Vec2] = [[0, 0.12], [0.16, 0.6], [0.32, 0.92], [0.46, 1], [0.62, 0.92], [0.8, 0.66], [0.92, 0.36], [1, 0.08]]
            let ribs = bubble ? clear : framed
            let rows = ribs.map { arch(x0 + L * $0.x, $0.y) }
            var m = Mesh(rows.flatMap { $0 })
            m.crease = 1.2
            for i in 0..<rows.count - 1 { for j in 0..<M - 1 { let a = i * M + j; m.tri(a, a + 1, a + M); m.tri(a + 1, a + M + 1, a + M) } }
            glass(body, m)
            for j in [4, 10] { for i in 1..<(bubble ? 3 : ribs.count) { add(body, .rod(rows[i - 1][j], rows[i][j], 0.03, 4), .metal) } }
            for j in [0, M - 1] { add(body, .rod(rows[0][j], rows[rows.count - 1][j], 0.05, 4), .metal) }
            add(body, plate(c.length * 0.46, c.width * 0.92, V(c.x, 0, c.z + 0.02), 18), .dark)
            add(body, .box(0.1, c.width * 1.5, 0.24, at: V(c.x + L * 0.27, 0, c.z + 0.12)), .dark) // instrument panel
            add(body, .box(0.1, c.width * 0.9, c.height * 0.75, at: V(c.x - L * 0.2, 0, c.z + c.height * 0.36)), .dark) // armoured seat back
            for i in bubble ? [2] : [2, 3, 4] { for j in 1..<M { add(body, .rod(rows[i][j - 1], rows[i][j], 0.028, 4), .metal) } }
            pilot(c.x - 0.06, c.z + c.height * 0.52)
        }
        if let g = shape.glassNose {
            let profile: [(Float, Float)] = [(0, g.radius), (g.length * 0.45, g.radius * 0.86), (g.length * 0.8, g.radius * 0.5), (g.length, 0.01)]
            glass(body, .lathe(profile, at: V(g.x, 0, g.z), 20))
            for k in 0..<6 {
                let a = Float(k) / 6 * tau + 0.26
                func at(_ q: (Float, Float)) -> Vec3 { V(g.x + q.0, cos(a) * q.1, g.z + sin(a) * q.1) }
                for i in 1..<profile.count { add(body, .rod(at(profile[i - 1]), at(profile[i]), 0.045, 4), .metal) }
            }
        }
    }
}

// MARK: Far away

extension PlaneBuilder {
    /// The whole aircraft in one part of a few hundred triangles.
    static func far(_ s: Shape, _ livery: Livery) -> Piece {
        let out = Piece()
        func paint(_ m: Mesh, _ fixed: Livery.View? = nil) {
            out.add(m, .paint) { p in
                let n = cross(p.1 - p.0, p.2 - p.0), v = fixed ?? (abs(n.y) > abs(n.z) * 0.8 ? .side : n.z >= 0 ? .top : .bottom)
                return (livery.uv(v, p.0), livery.uv(v, p.1), livery.uv(v, p.2))
            }
        }
        func add(_ m: Mesh, _ c: Swatch) { out.add(m, .paint, at: Livery.uv(c)) }
        func ring(_ r: [Ring]) -> [Ring] { r.count > 6 ? r.enumerated().filter { $0.offset % 2 == 0 || $0.offset == r.count - 1 }.map(\.element) : r }
        paint(hull(ring(s.fuselage), min(s.boxiness, 3), 0, 8))
        for b in s.bodies ?? [] { for y in b.y != 0 ? [b.y, -b.y] : [0] { paint(hull(b.sections.count > 4 ? ring(b.sections) : b.sections, 2, y, 5)) } }
        let foil: [Vec2] = [[1, 0], [0.3, 0.55], [0, 0], [0.3, -0.45]]
        for w in s.wings + (s.tailplane.map { [$0] } ?? []) {
            var f = [w.stations[0][0]]
            for q: Float in [0.5, 0.88, 1] { f.append(q) }
            if w.stations.contains(where: { $0[1] < 0 || $0[3] < 0 }) || w.stations[0][0] > 0 { f.insert(w.stations[1][0], at: 1) }
            for side: Float in [1, -1] {
                let m = Loft(f.map { k -> [Vec3] in
                    let t = w.at(side, k), h: Float = w.thickness * t.chord * t.thick
                    return foil.map { q -> Vec3 in V(t.le - q.x * t.chord, t.s, t.off + q.y * h) }
                }).closed
                out.add(m, .paint) { p in
                    let up = cross(p.1 - p.0, p.2 - p.0).z >= 0, v: Livery.View = w.plain == true ? (up ? .plainTop : .plainBottom) : up ? .top : .bottom
                    return (livery.uv(v, p.0), livery.uv(v, p.1), livery.uv(v, p.2))
                }
            }
        }
        let f = s.fin
        for y in f.y.map({ [$0, -$0] }) ?? [0] {
            func fin(_ k: Float, _ z: Float) -> [Vec3] {
                let le: Float = f.x - f.sweep * k, c: Float = f.chord + (f.tipChord - f.chord) * k, thick: Float = 0.045 * c, mid: Float = le - c * 0.4
                return [V(le, y, z), V(mid, y + thick, z), V(le - c, y, z), V(mid, y - thick, z)]
            }
            paint(Loft([fin(0, f.z - 0.1), fin(1, f.z + f.height)]).closed, .side)
            if let b = f.below { paint(Loft([fin(1, f.z - b), fin(0, f.z)]).closed, .side) }
        }
        for e in s.engines {
            let r = e.radius, x = e.at.x, l = e.length, at = V(0, e.at.y, e.at.z)
            if e.rocket { continue }
            if r > 0 {
                paint(.lathe([(x - l - (e.jet ? 0 : 1.2), e.jet ? r * 0.5 : 0.05), (x - l * 0.4, r), (x - 0.15, r * 0.8)], at: at, 7))
                add(.lathe([(x - 0.15, r * 0.8), (x - 0.2, 0.01)], at: at, 7), .dark)
            } else { add(.lathe([(x - 0.1, 0.25), (x + 0.36, 0.01)], at: at, 6), .yellow) }
        }
        let c = s.cockpit
        add(.ball(V(c.length * 0.42, c.width * 0.9, c.height * (c.open ? 0.6 : 0.95)), at: V(c.x, 0, c.z), 6, 4), .canopy)
        if let g = s.glassNose { add(.lathe([(0, g.radius), (g.length * 0.6, g.radius * 0.75), (g.length, 0.01)], at: V(g.x, 0, g.z), 8), .canopy) }
        if let w = s.wheels { for y in [w.at.y, -w.at.y] { add(.box(w.radius * 2, w.radius * 0.5, w.radius * 1.8, at: V(w.at.x, y, w.at.z)), .dark) } }
        return out
    }
}
