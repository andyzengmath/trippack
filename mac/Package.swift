// swift-tools-version: 6.0
import PackageDescription

let package = Package(
  name: "TripPackMac",
  platforms: [.macOS(.v14)],
  targets: [
    .target(name: "TripPackCore"),
    // Thin AppKit glue; Swift 5 mode keeps it free of strict-concurrency ceremony.
    .executableTarget(name: "TripPack", dependencies: ["TripPackCore"], swiftSettings: [.swiftLanguageMode(.v5)]),
    .testTarget(name: "TripPackCoreTests", dependencies: ["TripPackCore"]),
  ]
)
