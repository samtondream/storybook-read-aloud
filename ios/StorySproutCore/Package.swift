// swift-tools-version: 5.9
import PackageDescription

let package = Package(
    name: "StorySproutCore",
    platforms: [
        .iOS(.v16),
        .macOS(.v13)
    ],
    products: [
        .library(
            name: "StorySproutCore",
            targets: ["StorySproutCore"]
        )
    ],
    targets: [
        .target(
            name: "StorySproutCore"
        ),
        .testTarget(
            name: "StorySproutCoreTests",
            dependencies: ["StorySproutCore"]
        )
    ]
)
