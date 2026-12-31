import ExpoModulesCore

public class HuddleCallsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("HuddleCalls")
    Events("token", "incoming", "answer", "end", "mute", "cancelled")

    OnStartObserving {
      HuddleCallCenter.shared.send = { [weak self] name, body in
        DispatchQueue.main.async { self?.sendEvent(name, body) }
      }
    }
    OnStopObserving {
      HuddleCallCenter.shared.send = nil
    }

    Function("start") { HuddleCallCenter.shared.start() }
    Function("token") { () -> String? in HuddleCallCenter.shared.token }
    Function("end") { (callID: String) in HuddleCallCenter.shared.end(callID) }
  }
}
