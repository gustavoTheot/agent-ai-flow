import AppKit
import WebKit

final class FloatingPanel: NSPanel {
  override var canBecomeKey: Bool { true }
  override var canBecomeMain: Bool { false }
}

final class MiniDelegate: NSObject, NSApplicationDelegate, WKScriptMessageHandler {
  private var panel: FloatingPanel?
  private let targetURL: URL

  init(url: URL) {
    self.targetURL = url
    super.init()
  }

  func applicationDidFinishLaunching(_ notification: Notification) {
    let width: CGFloat = 380
    let height: CGFloat = 440
    let screen = NSScreen.main?.visibleFrame ?? NSRect(x: 0, y: 0, width: 1200, height: 800)
    let frame = NSRect(
      x: screen.maxX - width - 20,
      y: screen.minY + 20,
      width: width,
      height: height
    )

    let panel = FloatingPanel(
      contentRect: frame,
      styleMask: [.borderless, .nonactivatingPanel, .resizable],
      backing: .buffered,
      defer: false
    )
    panel.level = .floating
    panel.isFloatingPanel = true
    panel.hidesOnDeactivate = false
    panel.becomesKeyOnlyIfNeeded = true
    panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
    panel.isOpaque = false
    panel.backgroundColor = .clear
    panel.hasShadow = true
    panel.minSize = NSSize(width: 320, height: 240)
    panel.isMovableByWindowBackground = false

    let config = WKWebViewConfiguration()
    config.userContentController.add(self, name: "torre")

    let webView = WKWebView(frame: NSRect(x: 0, y: 0, width: width, height: height), configuration: config)
    webView.autoresizingMask = [.width, .height]
    webView.setValue(false, forKey: "drawsBackground")
    webView.wantsLayer = true
    webView.layer?.cornerRadius = 14
    webView.layer?.masksToBounds = true
    webView.load(URLRequest(url: targetURL))

    let container = NSView(frame: NSRect(x: 0, y: 0, width: width, height: height))
    container.wantsLayer = true
    container.layer?.cornerRadius = 14
    container.layer?.masksToBounds = true
    container.addSubview(webView)

    panel.contentView = container
    panel.orderFrontRegardless()
    self.panel = panel
  }

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: Any], let action = body["action"] as? String else { return }
    switch action {
    case "close":
      NSApp.terminate(nil)
    case "open":
      if let raw = body["url"] as? String, let url = URL(string: raw) {
        NSWorkspace.shared.open(url)
      }
    case "drag":
      if let event = NSApp.currentEvent {
        panel?.performDrag(with: event)
      }
    case "attention":
      panel?.orderFrontRegardless()
      NSSound(named: NSSound.Name("Pop"))?.play()
    default:
      break
    }
  }
}

let rawURL = CommandLine.arguments.dropFirst().first ?? "http://127.0.0.1:4680/mini.html"
guard let url = URL(string: rawURL) else {
  fputs("URL inválida: \(rawURL)\n", stderr)
  exit(1)
}

let app = NSApplication.shared
app.setActivationPolicy(.accessory)
let delegate = MiniDelegate(url: url)
app.delegate = delegate
app.run()
