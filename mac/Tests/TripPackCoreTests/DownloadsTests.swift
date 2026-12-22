import Foundation
import Testing
import TripPackCore

private let downloads = URL(fileURLWithPath: "/Users/x/Downloads")

@Test func keepsTheSuggestedName() {
  #expect(
    downloadDestination(suggestedFilename: "trippack-2026-12-12.json", in: downloads, fileExists: { _ in false }).path
      == "/Users/x/Downloads/trippack-2026-12-12.json")
}

@Test func numbersTheNameWhenTaken() {
  let taken: Set<String> = ["/Users/x/Downloads/b.json", "/Users/x/Downloads/b 2.json"]
  #expect(
    downloadDestination(suggestedFilename: "b.json", in: downloads, fileExists: { taken.contains($0.path) })
      .lastPathComponent == "b 3.json")
}

@Test func neverLeavesTheFolder() {
  #expect(
    downloadDestination(suggestedFilename: "../../evil.json", in: downloads, fileExists: { _ in false }).path
      == "/Users/x/Downloads/evil.json")
  #expect(
    downloadDestination(suggestedFilename: "", in: downloads, fileExists: { _ in false }).lastPathComponent
      == "TripPack 备份.json")
}
