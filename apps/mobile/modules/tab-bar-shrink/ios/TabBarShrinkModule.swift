import ExpoModulesCore
import UIKit

/// Shrinks Apple's own floating tab bar to its icons and back. `minimizeBehavior` can only collapse
/// it to the current tab's icon; this keeps all of them, and the bar stays the system's (Liquid
/// Glass, dragging between tabs).
public class TabBarShrinkModule: Module {
  private static let scale: CGFloat = 0.8
  /// The floating bar's height; the rest of UITabBar is the gap below it.
  private static let barHeight: CGFloat = 62

  /// The names taken off while small, by tab.
  private var titles: [String: String] = [:]

  public func definition() -> ModuleDefinition {
    Name("TabBarShrink")

    AsyncFunction("setShrunk") { (shrunk: Bool) in
      self.setShrunk(shrunk)
    }.runOnQueue(.main)
  }

  private func setShrunk(_ shrunk: Bool) {
    // Before iOS 26 the bar is a full-width strip, and on iPad it's at the top.
    guard #available(iOS 26.0, *), UIDevice.current.userInterfaceIdiom == .phone,
      let controller = Self.findTabBarController()
    else { return }
    let tabBar = controller.tabBar

    for tab in controller.tabs {
      if shrunk {
        if !tab.title.isEmpty { titles[tab.identifier] = tab.title }
      } else if let title = titles.removeValue(forKey: tab.identifier), tab.title.isEmpty {
        tab.title = title
      }
    }
    if shrunk {
      for tab in controller.tabs {
        // VoiceOver still reads the name.
        tab.accessibilityLabel = titles[tab.identifier]
        tab.title = ""
      }
    }

    UIView.animate(withDuration: 0.25, delay: 0, options: [.beginFromCurrentState, .allowUserInteraction]) {
      tabBar.layoutIfNeeded()
    }

    // The layer's contents, not `tabBar.transform`: UIKit sets the bar's frame again on every
    // layout, which undoes a transform on the bar itself. Taps and drags follow this one too.
    let layer = tabBar.layer
    var target = CATransform3DIdentity
    if shrunk {
      // Scaled around its middle, then moved down so its bottom edge stays put.
      let drop = (Self.barHeight - tabBar.bounds.height / 2) * (1 - Self.scale)
      target = CATransform3DScale(CATransform3DMakeTranslation(0, drop, 0), Self.scale, Self.scale, 1)
    }
    let spring = CASpringAnimation(perceptualDuration: 0.35, bounce: 0.1)
    spring.keyPath = "sublayerTransform"
    spring.fromValue = (layer.presentation() ?? layer).sublayerTransform
    spring.toValue = target
    spring.duration = spring.settlingDuration
    layer.sublayerTransform = target
    layer.add(spring, forKey: "shrink")
  }

  private static func findTabBarController() -> UITabBarController? {
    let windows = UIApplication.shared.connectedScenes
      .compactMap { $0 as? UIWindowScene }
      .flatMap(\.windows)
    for window in windows {
      if let root = window.rootViewController, let found = find(in: root) { return found }
    }
    return nil
  }

  private static func find(in controller: UIViewController) -> UITabBarController? {
    if let tabs = controller as? UITabBarController { return tabs }
    for child in controller.children {
      if let found = find(in: child) { return found }
    }
    return nil
  }
}
