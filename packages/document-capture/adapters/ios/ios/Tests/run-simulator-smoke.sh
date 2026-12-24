#!/bin/sh
# Builds the smoke harness for the iOS Simulator and runs it inside a booted simulator with `simctl spawn`. Needs Xcode and a simulator runtime.
# Usage: run-simulator-smoke.sh [simulator name or UDID]   (default: first available iPhone)
# Boots the simulator if it is off and shuts it down again only in that case. No app is installed, no camera is used, nothing is signed or submitted.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
dev="${1:-}"
if [ -z "$dev" ]; then
  dev="$(xcrun simctl list devices available | grep -m1 'iPhone' | sed -E 's/.*\(([0-9A-F-]{36})\).*/\1/')"
fi
[ -n "$dev" ] || { echo "no iPhone simulator available" >&2; exit 2; }
out="$(mktemp -d)"
booted_here=0
cleanup() { rm -rf "$out"; if [ "$booted_here" = 1 ]; then xcrun simctl shutdown "$dev" >/dev/null 2>&1 || true; fi; }
trap cleanup EXIT
sdk="$(xcrun --sdk iphonesimulator --show-sdk-path)"
arch="$(uname -m | sed 's/x86_64/x86_64/;s/arm64/arm64/')"
# main.swift must be named so the compiler treats it as the entry point
cp "$here/SimulatorSmoke.swift" "$out/main.swift"
xcrun swiftc -swift-version 5 -sdk "$sdk" -target "$arch-apple-ios16.4-simulator" -o "$out/harness" "$here/../ScanPolicy.swift" "$here/../PageStore.swift" "$here/../DocumentScannerCore.swift" "$out/main.swift" 2>&1 | grep -v 'incompatible-sysroot' || true
if ! xcrun simctl list devices booted | grep -q "$dev"; then xcrun simctl boot "$dev"; booted_here=1; fi
xcrun simctl bootstatus "$dev" >/dev/null 2>&1 || true
xcrun simctl spawn "$dev" "$out/harness"
