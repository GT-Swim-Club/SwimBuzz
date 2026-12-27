import ExpoModulesCore
import UIKit

/// Apple's segmented control: on iOS 26 its selected pill turns to Liquid Glass and can be dragged along.
public class SegmentedToggleModule: Module {
  public func definition() -> ModuleDefinition {
    Name("SegmentedToggle")

    View(SegmentedToggleView.self) {
      Events("onSelect")

      Prop("labels") { (view: SegmentedToggleView, labels: [String]) in view.labels = labels }
      Prop("selectedIndex") { (view: SegmentedToggleView, index: Int) in view.selectedIndex = index }
      Prop("textColor") { (view: SegmentedToggleView, color: UIColor?) in view.textColor = color }
      Prop("selectedTextColor") { (view: SegmentedToggleView, color: UIColor?) in view.selectedTextColor = color }
      Prop("pillColor") { (view: SegmentedToggleView, color: UIColor?) in view.pillColor = color }

      OnViewDidUpdateProps { view in view.apply() }
    }
  }
}

class SegmentedToggleView: ExpoView {
  let onSelect = EventDispatcher()
  private let control = DraggableSegmentedControl()
  /// The see-through glass behind the options, in place of the control's own gray one.
  private let track = UIVisualEffectView()

  var labels: [String] = []
  var selectedIndex = -1
  var textColor: UIColor?
  var selectedTextColor: UIColor?
  var pillColor: UIColor?

  required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    control.addTarget(self, action: #selector(changed), for: .valueChanged)
    if #available(iOS 26.0, *) {
      track.effect = UIGlassEffect(style: .regular)
      track.cornerConfiguration = .capsule()
      track.isUserInteractionEnabled = false
      addSubview(track)
    }
    addSubview(control)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    track.frame = bounds
    control.frame = bounds
  }

  func apply() {
    let current = (0..<control.numberOfSegments).map { control.titleForSegment(at: $0) ?? "" }
    if current != labels {
      control.removeAllSegments()
      for (index, label) in labels.enumerated() {
        control.insertSegment(withTitle: label, at: index, animated: false)
      }
    }
    control.selectedSegmentTintColor = pillColor
    control.setTitleTextAttributes(attributes(textColor), for: .normal)
    control.setTitleTextAttributes(attributes(selectedTextColor), for: .selected)
    let next = labels.indices.contains(selectedIndex) ? selectedIndex : UISegmentedControl.noSegment
    if control.selectedSegmentIndex != next { control.selectedSegmentIndex = next }
  }

  private func attributes(_ color: UIColor?) -> [NSAttributedString.Key: Any] {
    [.foregroundColor: color ?? .label, .font: UIFont.systemFont(ofSize: 14, weight: .semibold)]
  }

  @objc private func changed() {
    selectedIndex = control.selectedSegmentIndex
    onSelect(["index": selectedIndex])
  }
}

/// Keeps a sideways drag for itself: the page's scroll view, or swiping back, would otherwise take
/// the touch over partway along. Up and down still scrolls the page.
private class DraggableSegmentedControl: UISegmentedControl {
  /// Hides the gray track. It has no setting of its own, and replacing it with an image
  /// (`setBackgroundImage`) would also turn off the Liquid Glass pill. The labels and the pill are
  /// in another subview; if a later iOS moves things around, the gray just shows again.
  override func layoutSubviews() {
    super.layoutSubviews()
    guard #available(iOS 26.0, *) else { return }
    for view in subviews where view is UIImageView || view.subviews.isEmpty {
      view.isHidden = true
    }
  }

  override func gestureRecognizerShouldBegin(_ recognizer: UIGestureRecognizer) -> Bool {
    if let pan = recognizer as? UIPanGestureRecognizer, let owner = pan.view, !owner.isDescendant(of: self) {
      let velocity = pan.velocity(in: self)
      if abs(velocity.x) > abs(velocity.y) { return false }
    }
    return super.gestureRecognizerShouldBegin(recognizer)
  }
}
