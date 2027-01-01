// A Huddle call rings like a phone call: iPhone's own incoming call screen and ringtone, even when Huddle is closed or
// the phone is locked. Huddle's server sends a VoIP push; this shows it with CallKit at once, as iOS requires, and
// tells the app's JavaScript when the person answers or declines.
import AVFoundation
import CallKit
import PushKit
import livekit_react_native_webrtc

final class HuddleCallCenter: NSObject, PKPushRegistryDelegate, CXProviderDelegate {
  static let shared = HuddleCallCenter()

  private var registry: PKPushRegistry?
  private let provider: CXProvider
  /** This phone's VoIP push token, in hex, once iOS gives it. */
  private var givenToken: String?
  var token: String? {
    if let givenToken { return givenToken }
    guard let data = registry?.pushToken(for: .voIP) else { return nil }
    return data.map { String(format: "%02x", $0) }.joined()
  }
  /** CallKit's id for each ringing or answered call, by Huddle's call id. */
  private var calls: [UUID: String] = [:]
  /** Things that happened before the app's JavaScript was listening, such as answering from the lock screen. */
  private var waiting: [(String, [String: Any])] = []
  var send: ((String, [String: Any]) -> Void)? {
    didSet {
      guard let send else { return }
      let earlier = waiting
      waiting = []
      for (name, body) in earlier { send(name, body) }
    }
  }

  override init() {
    let config = CXProviderConfiguration()
    config.supportsVideo = true
    config.maximumCallsPerCallGroup = 1
    config.maximumCallGroups = 1
    config.supportedHandleTypes = [.generic]
    config.includesCallsInRecents = true
    provider = CXProvider(configuration: config)
    super.init()
    provider.setDelegate(self, queue: nil)
  }

  /** Called as Huddle starts, even when iOS wakes it in the background for a call. */
  func start() {
    if registry != nil { return }
    let registry = PKPushRegistry(queue: .main)
    registry.delegate = self
    registry.desiredPushTypes = [.voIP]
    self.registry = registry
  }

  private func emit(_ name: String, _ body: [String: Any]) {
    if let send { send(name, body) } else { waiting.append((name, body)) }
  }

  func pushRegistry(_ registry: PKPushRegistry, didUpdate pushCredentials: PKPushCredentials, for type: PKPushType) {
    let hex = pushCredentials.token.map { String(format: "%02x", $0) }.joined()
    givenToken = hex
    emit("token", ["token": hex])
  }

  func pushRegistry(_ registry: PKPushRegistry, didInvalidatePushTokenFor type: PKPushType) {
    givenToken = nil
  }

  func pushRegistry(_ registry: PKPushRegistry, didReceiveIncomingPushWith payload: PKPushPayload, for type: PKPushType, completion: @escaping () -> Void) {
    let data = payload.dictionaryPayload
    let callID = data["callID"] as? String ?? UUID().uuidString
    let name = data["name"] as? String ?? "Huddle"
    let isVideo = data["isVideo"] as? Bool ?? false
    let isEnded = data["ended"] as? Bool ?? false
    // iOS needs every VoIP push shown as a call right away. The same call twice rings only once.
    if calls.values.contains(callID) {
      if isEnded { end(callID); emit("cancelled", ["callID": callID]) }
      completion()
      return
    }
    let uuid = UUID()
    calls[uuid] = callID
    let update = CXCallUpdate()
    update.remoteHandle = CXHandle(type: .generic, value: name)
    update.localizedCallerName = name
    update.hasVideo = isVideo
    update.supportsHolding = false
    update.supportsGrouping = false
    update.supportsUngrouping = false
    update.supportsDTMF = false
    provider.reportNewIncomingCall(with: uuid, update: update) { [weak self] error in
      if error != nil { self?.calls.removeValue(forKey: uuid) }
      // The caller hung up before this push arrived: iOS still needs it shown, so it is shown and ended at once.
      else if isEnded { self?.end(callID) }
      else { self?.emit("incoming", ["callID": callID, "name": name, "isVideo": isVideo]) }
      completion()
    }
  }

  /** The call ended in Huddle, or was answered or cancelled elsewhere: iPhone's call screen goes away. */
  func end(_ callID: String) {
    for (uuid, id) in calls where id == callID {
      provider.reportCall(with: uuid, endedAt: Date(), reason: .remoteEnded)
      calls.removeValue(forKey: uuid)
    }
  }

  func providerDidReset(_ provider: CXProvider) {
    calls.removeAll()
  }

  func provider(_ provider: CXProvider, perform action: CXAnswerCallAction) {
    // Answered on iPhone's call screen: iPhone owns the sound from here. The call's audio waits for it to be turned on
    // (didActivate) instead of turning it on itself, which Apple doesn't allow and which left calls silent.
    let audio = LKRTCAudioSession.sharedInstance()
    audio.useManualAudio = true
    audio.isAudioEnabled = false
    emit("answer", ["callID": calls[action.callUUID] ?? ""])
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXEndCallAction) {
    let callID = calls.removeValue(forKey: action.callUUID) ?? ""
    emit("end", ["callID": callID])
    if calls.isEmpty { LKRTCAudioSession.sharedInstance().useManualAudio = false }
    action.fulfill()
  }

  func provider(_ provider: CXProvider, perform action: CXSetMutedCallAction) {
    emit("mute", ["callID": calls[action.callUUID] ?? "", "isMuted": action.isMuted])
    action.fulfill()
  }

  // iPhone's call screen turns the sound on and off for a call: the call's audio (WebRTC) has to be told, or a call
  // answered there can be silent.
  func provider(_ provider: CXProvider, didActivate audioSession: AVAudioSession) {
    let audio = LKRTCAudioSession.sharedInstance()
    audio.audioSessionDidActivate(audioSession)
    audio.isAudioEnabled = true
  }
  func provider(_ provider: CXProvider, didDeactivate audioSession: AVAudioSession) {
    let audio = LKRTCAudioSession.sharedInstance()
    audio.audioSessionDidDeactivate(audioSession)
    audio.isAudioEnabled = false
    // Calls made from Huddle (not through iPhone's call screen) turn their own sound on again.
    audio.useManualAudio = false
  }
}
