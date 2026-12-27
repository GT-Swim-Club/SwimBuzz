Pod::Spec.new do |s|
  s.name           = 'TabBarShrink'
  s.version        = '1.0.0'
  s.summary        = 'Shrinks the native tab bar to its icons'
  s.description    = 'Shrinks the native tab bar to its icons while scrolling'
  s.license        = 'UNLICENSED'
  s.author         = 'SwimBuzz'
  s.homepage       = 'https://docs.expo.dev/modules/'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.{h,m,swift}'
  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
    'SWIFT_COMPILATION_MODE' => 'wholemodule'
  }
end
