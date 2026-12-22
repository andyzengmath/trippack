import Foundation

/// Where to save a download in `directory`: the suggested name's last path component without `/` or `:`
/// (`TripPack 备份.json` when nothing is left), numbered `name 2.ext`, `name 3.ext`, … when the name is taken.
public func downloadDestination(suggestedFilename: String, in directory: URL, fileExists: (URL) -> Bool) -> URL {
  let last = suggestedFilename.split(separator: "/").last.map(String.init) ?? ""
  var name = last.replacingOccurrences(of: ":", with: "").trimmingCharacters(in: .whitespacesAndNewlines)
  if name.isEmpty || name == "." || name == ".." { name = "TripPack 备份.json" }

  let first = directory.appending(component: name)
  if !fileExists(first) { return first }
  let stem = (name as NSString).deletingPathExtension
  let ext = (name as NSString).pathExtension
  var n = 2
  while true {
    let candidate = directory.appending(component: ext.isEmpty ? "\(stem) \(n)" : "\(stem) \(n).\(ext)")
    if !fileExists(candidate) { return candidate }
    n += 1
  }
}
