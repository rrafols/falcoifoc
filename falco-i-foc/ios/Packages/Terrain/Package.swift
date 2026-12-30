// swift-tools-version: 6.0
import PackageDescription

// Fast also when it runs from Xcode: without this, loading the terrain takes several cores.
let fast: [SwiftSetting] = [.unsafeFlags(["-O"], .when(configuration: .debug))]

let package = Package(
    name: "Terrain",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Terrain", targets: ["Terrain"])],
    dependencies: [.package(path: "../Core")],
    targets: [
        .target(name: "Terrain", dependencies: ["Core"], resources: [.copy("Resources/city.bin"), .copy("Lamps")], swiftSettings: fast),
        .testTarget(name: "TerrainTests", dependencies: ["Terrain"]),
    ],
    swiftLanguageModes: [.v5]
)
