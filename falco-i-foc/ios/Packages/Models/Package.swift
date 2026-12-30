// swift-tools-version: 6.0
import PackageDescription

// Fast also when it runs from Xcode: without this, loading the terrain takes several cores.
let fast: [SwiftSetting] = [.unsafeFlags(["-O"], .when(configuration: .debug))]

let package = Package(
    name: "Models",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Models", targets: ["Models"])],
    dependencies: [.package(path: "../Core")],
    targets: [
        .target(name: "Models", dependencies: ["Core"], resources: [.copy("Planes")], swiftSettings: fast),
        // Pictures of the models, to look at on a Mac: swift run -c release ModelSheets <folder> [names…]
        .executableTarget(name: "ModelSheets", dependencies: ["Models"]),
        .testTarget(name: "ModelsTests", dependencies: ["Models"]),
    ],
    swiftLanguageModes: [.v5]
)
