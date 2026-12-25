/// A tile of the Web Mercator quadtree; x grows to the east, y to the south.
struct TileID: Hashable, Sendable, CustomStringConvertible {
    var z: Int, x: Int, y: Int
    init(_ z: Int, _ x: Int, _ y: Int) { self.z = z; self.x = x; self.y = y }
    /// The tile `levels` coarser that contains this one.
    func up(_ levels: Int) -> TileID { TileID(z - levels, x >> levels, y >> levels) }
    var children: [TileID] { (0..<4).map { TileID(z + 1, x * 2 + $0 & 1, y * 2 + $0 >> 1) } }
    var description: String { "\(z)/\(x)/\(y)" }
}
