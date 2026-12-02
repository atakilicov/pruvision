import ExpoModulesCore
import UIKit

/// iOS wakes the app for a Bluetooth discovery in the background and suspends
/// it again after about ten seconds. A background task asks for more time
/// (about thirty seconds) so queued evidence is sent before that.
public class BackgroundTimeModule: Module {
  public func definition() -> ModuleDefinition {
    Name("BackgroundTime")

    /// Returns an identifier for `end`, or -1 if iOS granted no time.
    AsyncFunction("begin") { (name: String) -> Int in
      let task = TaskBox()
      task.id = UIApplication.shared.beginBackgroundTask(withName: name) {
        // Time is up: end it, or iOS terminates the app.
        UIApplication.shared.endBackgroundTask(task.id)
      }
      return task.id == .invalid ? -1 : task.id.rawValue
    }.runOnQueue(.main)

    AsyncFunction("end") { (id: Int) in
      if id >= 0 {
        UIApplication.shared.endBackgroundTask(UIBackgroundTaskIdentifier(rawValue: id))
      }
    }.runOnQueue(.main)
  }
}

/// Holds the identifier for the expiration handler, which iOS calls on the main thread.
private final class TaskBox: @unchecked Sendable {
  var id = UIBackgroundTaskIdentifier.invalid
}
