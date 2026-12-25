// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "Audio",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "Audio", targets: ["Audio"])],
    dependencies: [.package(path: "../Core")],
    targets: [
        // Optimised in debug builds too: without it, the audio thread allocates and is 20 times slower, and the sound breaks up.
        .target(name: "Audio", dependencies: ["Core"], swiftSettings: [.unsafeFlags(["-O"], .when(configuration: .debug))]),
        .testTarget(name: "AudioTests", dependencies: ["Audio"]),
    ],
    swiftLanguageModes: [.v5]
)
