// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "GameUI",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "GameUI", targets: ["GameUI"])],
    dependencies: [.package(path: "../Core")],
    targets: [
        .target(name: "GameUI", dependencies: ["Core"], resources: [.process("Resources")]),
        .testTarget(name: "GameUITests", dependencies: ["GameUI"]),
    ],
    swiftLanguageModes: [.v5]
)
