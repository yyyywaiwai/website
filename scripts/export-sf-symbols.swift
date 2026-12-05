// Run from the repository root on macOS: swift scripts/export-sf-symbols.swift
import AppKit

let symbols = [
    "apple.logo", "arrow.up.right", "checkmark", "chevron.down", "chevron.left", "chevron.right",
    "chevron.up.chevron.down", "circle.lefthalf.filled", "doc.text",
    "dock.rectangle", "folder", "house", "link",
    "list.bullet", "magnifyingglass", "music.note", "person.crop.circle", "photo", "plus", "rectangle.grid.1x2", "rectangle.split.3x1", "sidebar.left", "sidebar.right",
    "square.grid.2x2", "switch.2", "wifi", "xmark",
]
let directory = URL(fileURLWithPath: "public/sf-symbols", isDirectory: true)
try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
let configuration = NSImage.SymbolConfiguration(pointSize: 16, weight: .regular, scale: .medium)
for name in symbols {
    guard let image = NSImage(systemSymbolName: name, accessibilityDescription: nil)?.withSymbolConfiguration(configuration)
    else { fatalError("Missing system symbol: " + name) }
    let size = image.size
    let bitmap = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size.width) * 6,
        pixelsHigh: Int(size.height) * 6, bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true,
        isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: bitmap)
    NSGraphicsContext.current!.cgContext.scaleBy(x: 6, y: 6)
    image.draw(in: NSRect(origin: .zero, size: size), from: .zero, operation: .sourceOver, fraction: 1)
    NSGraphicsContext.restoreGraphicsState()
    let png = bitmap.representation(using: .png, properties: [:])!
    try png.write(to: directory.appendingPathComponent(name + ".png"), options: .atomic)
}
