#!/bin/sh
# Compiles ScanPolicy.swift + PageStore.swift + LogicTests.swift with the host Swift toolchain (macOS, Xcode command line tools) and runs them.
# No device, no simulator, no Expo. Exit code 0 only when every check passes.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
out="$(mktemp -d)"
trap 'rm -rf "$out"' EXIT
xcrun swiftc -swift-version 5 -parse-as-library -o "$out/logic-tests" "$here/../ScanPolicy.swift" "$here/../PageStore.swift" "$here/LogicTests.swift"
"$out/logic-tests"
