import Core
import simd
import XCTest
@testable import Terrain

@MainActor final class TownLightsTests: XCTestCase {
    func testLampsAndCars() throws {
        let city = try XCTUnwrap(GameData.battles.arenas.first { $0.id == "barcelona" }), l = try XCTUnwrap(TownLights(city))
        XCTAssertGreaterThan(l.lamps.count, 50_000)
        XCTAssertLessThan(l.lamps.map { simd_length(Vec2($0.position.x, $0.position.y)) }.min()!, 300) // round the middle of the battle
        for _ in 0..<120 { l.update(1 / 60, eye: [0, 0, 400]) { _, _ in 12 } }
        XCTAssertEqual(l.changes, 1)
        XCTAssertTrue(l.lamps.allSatisfy { $0.position.z >= 17 })
        XCTAssertGreaterThan(l.cars.count, 300)
        let was = l.cars
        l.update(1 / 60, eye: [0, 0, 400]) { _, _ in 12 }
        // They drive on: nobody jumps, except those that have come to the end of a road.
        let steps = zip(was, l.cars).map { simd_distance($0.position, $1.position) }.sorted()
        XCTAssertGreaterThan(steps[steps.count / 2], 0.05); XCTAssertLessThan(steps[steps.count / 2], 0.6)
        measure { for _ in 0..<60 { l.update(1 / 60, eye: [0, 0, 400]) { _, _ in 12 } } }
    }
    func testNoStreetsOf1956() {
        for b in GameData.battles.all where b.arcade.old == true { XCTAssertNil(TownLights(b)) }
        for id in ["nuria", "pedraforca", "montserrat", "costabrava", "delta"] { XCTAssertNotNil(TownLights(GameData.battles.arenas.first { $0.id == id }!)) }
    }
}
