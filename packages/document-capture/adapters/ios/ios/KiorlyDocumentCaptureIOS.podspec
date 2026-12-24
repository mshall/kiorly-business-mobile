require 'json'

package = JSON.parse(File.read(File.join(__dir__, '..', 'package.json')))

Pod::Spec.new do |s|
  s.name           = 'KiorlyDocumentCaptureIOS'
  s.version        = package['version']
  s.summary        = package['description']
  s.description    = package['description']
  s.license        = 'UNLICENSED'
  s.author         = 'Kiorly'
  s.homepage       = 'https://kiorly.com'
  # Same floor as the other native modules of the app (expo-secure-store). VisionKit itself needs iOS 13; the adapter also checks at run time.
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: 'https://github.com/mshall/kiorly-business-mobile.git' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  # System frameworks only. No third-party scanner, no network SDK.
  s.frameworks = 'VisionKit', 'AVFoundation', 'UIKit'

  s.source_files = '*.{h,m,swift}'
  s.exclude_files = 'Tests/**'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
