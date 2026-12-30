// swift-tools-version: 6.0
import PackageDescription

// Fast also when it runs from Xcode: without this, loading the terrain takes several cores.
let fast: [SwiftSetting] = [.unsafeFlags(["-O"], .when(configuration: .debug))]

let package = Package(
    name: "Render",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Render", targets: ["Render"])],
    dependencies: [.package(path: "../Core"), .package(path: "../Models")],
    targets: [
        .target(name: "Render", dependencies: ["Core"], swiftSettings: fast),
        // Only for development, not in the library, which needs nothing but Core: made-up hills, and pictures of them with the real
        // aircraft (see main.swift there).
        .target(name: "RenderFakes", dependencies: ["Core"], path: "Dev/RenderFakes"),
        .executableTarget(name: "render-dev", dependencies: ["Render", "RenderFakes", "Core", "Models"], path: "Dev/render-dev"),
        .testTarget(name: "RenderTests", dependencies: ["Render", "RenderFakes", "Core", "Models"]),
    ],
    swiftLanguageModes: [.v5]
)
