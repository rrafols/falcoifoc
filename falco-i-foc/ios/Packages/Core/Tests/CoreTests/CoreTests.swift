import Testing
@testable import Core

@Test func dataLoads() {
    #expect(GameData.specs.count == PlaneID.allCases.count)
    #expect(GameData.battles.all.count == 41)
    #expect(GameData.battles.historic.contains { $0.arcade.waves?.isEmpty == false })
    #expect(GameData.arcade.planes.count == 20)
    #expect(GameData.arcade.handling[.spitfire] != nil)
    #expect(GameData.medals.count == 14 && !GameData.upgrades.isEmpty && !GameData.shapes.isEmpty)
    #expect(MemoryLayout<TerrainVertex>.stride == 32 && MemoryLayout<ModelVertex>.stride == 32)
}
@Test func translates() {
    Language.current = .ca
    #expect(t("Wave {n}", ["n": 3]) == "Onada 3")
}
