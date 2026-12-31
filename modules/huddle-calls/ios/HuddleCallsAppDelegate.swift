import ExpoModulesCore

/** Starts listening for VoIP pushes as Huddle launches, before anything else, so a call can ring when Huddle was closed. */
public class HuddleCallsAppDelegate: ExpoAppDelegateSubscriber {
  public func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
    HuddleCallCenter.shared.start()
    return true
  }
}
