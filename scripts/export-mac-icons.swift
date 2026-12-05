// Run from the repository root on macOS with the Dock's dark icon style selected.
// Reads only built-in app icons, generic device art, and appearance preview resources.
import AppKit

let root = URL(fileURLWithPath: "public/desktop-icons", isDirectory: true)
let core = "/System/Library/CoreServices"
let types = core + "/CoreTypes.bundle/Contents/Resources"
let appearanceExtension = "/System/Library/ExtensionKit/Extensions/Appearance.appex"
let apps = [
    ("finder", core + "/Finder.app", "Finder"),
    ("music", "/System/Applications/Music.app", "AppIcon"),
    ("settings", "/System/Applications/System Settings.app", "Settings"),
    ("about", core + "/Applications/About This Mac.app", "AppIcon"),
]

func fileImage(_ path: String) -> NSImage {
    guard let image = NSImage(contentsOfFile: path) else { fatalError("Missing system resource: " + path) }
    return image
}

func export(_ name: String, _ image: NSImage, _ size: CGSize, crop: CGRect? = nil) throws {
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width), pixelsHigh: Int(size.height),
        bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    let context = NSGraphicsContext(bitmapImageRep: bitmap)!
    NSGraphicsContext.current = context
    context.imageInterpolation = .high
    image.draw(in: CGRect(origin: .zero, size: size), from: .zero, operation: .copy, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
    if name == "finder-dark" {
        let pixel = bitmap.colorAt(x: Int(size.width * 0.26), y: Int(size.height * 0.75))!.usingColorSpace(.sRGB)!
        guard max(pixel.redComponent, pixel.greenComponent, pixel.blueComponent) < 0.65 else {
            fatalError("Select dark app icons in System Settings before exporting the dark Dock artwork.")
        }
    }
    let source = bitmap.cgImage!
    let png = NSBitmapImageRep(cgImage: crop.flatMap { source.cropping(to: $0) } ?? source)
    try png.representation(using: .png, properties: [:])!.write(to: root.appendingPathComponent(name + ".png"), options: .atomic)
}

try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
let icon = CGSize(width: 256, height: 256)
let tile = CGRect(x: 16, y: 16, width: 224, height: 224)
for (name, app, resource) in apps {
    try export(name, fileImage(app + "/Contents/Resources/" + resource + ".icns"), icon, crop: tile)
    try export(name + "-dark", NSWorkspace.shared.icon(forFile: app), icon, crop: tile)
}
try export("folder", fileImage(types + "/GenericFolderIcon.icns"), icon)
try export("drive", fileImage("/System/Library/Extensions/IOStorageFamily.kext/Contents/Resources/Internal.icns"), icon)
try export("notebook", fileImage(types + "/com.apple.macbookpro-14-2021-space-gray.icns"), CGSize(width: 512, height: 512),
    crop: CGRect(x: 44, y: 160, width: 424, height: 260))
let bundle = Bundle(path: appearanceExtension)!
for mode in ["Light", "Dark", "Auto"] {
    guard let preview = bundle.image(forResource: "Appearance" + mode) else { fatalError("Missing appearance: " + mode) }
    try export("appearance-" + mode.lowercased(), preview, CGSize(width: 134, height: 88))
}
