Pod::Spec.new do |s|
  s.name           = 'HuddleCalls'
  s.version        = '1.0.0'
  s.summary        = 'Huddle calls ring like phone calls, with CallKit and VoIP pushes.'
  s.description    = 'Huddle calls ring like phone calls, with CallKit and VoIP pushes.'
  s.license        = 'UNLICENSED'
  s.author         = 'Huddle'
  s.homepage       = 'https://huddlechat.org'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { :git => '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'livekit-react-native-webrtc'
  s.frameworks = 'PushKit', 'CallKit', 'AVFoundation'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
  s.source_files = '**/*.{h,m,swift}'
end
