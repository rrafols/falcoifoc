// swift-tools-version: 6.0
import PackageDescription

// Fast also when it runs from Xcode: without this, loading the terrain takes several cores.
let fast: [SwiftSetting] = [.unsafeFlags(["-O"], .when(configuration: .debug))]

let package = Package(
    name: "Sim",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Sim", targets: ["Sim"])],
    dependencies: [.package(path: "../Core")],
    targets: [
        .target(name: "Sim", dependencies: ["Core"], swiftSettings: fast),
        .testTarget(name: "SimTests", dependencies: ["Sim"], exclude: ["web.json"]),
    ],
    swiftLanguageModes: [.v5]
)
