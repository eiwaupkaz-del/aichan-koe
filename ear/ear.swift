// 愛ちゃんの耳（aichan-ear）：愛ちゃんの窓（aichan-koe）の手伝いの小さなアプリ（2026-12-14・0.18.0）
// 使い方
//   aichan-ear list               … 音の出口の一覧を JSON で出す（許可はいらない）
//   aichan-ear set <uid>          … Mac の音の出口を変える（サウンドで選ぶのと同じ・許可はいらない）
//   aichan-ear procs              … 音を使っているアプリの一覧（調べる用・許可はいらない）
//   aichan-ear listen             … 窓から呼ぶ形。自分（アプリ）を開き、届いた音の大きさを標準出力に流す
//   aichan-ear tap <sock>         … アプリとして開かれたとき。Claude のアプリの声だけをじかに聞き、0.1 秒ごとの大きさ（dB）を sock へ送る
// 音は録らない・残さない・送らない。sock に流すのは大きさの数だけ。
import AudioToolbox
import CoreAudio
import Foundation

let TARGET = "com.anthropic.claudefordesktop"
setvbuf(stdout, nil, _IOLBF, 0)
signal(SIGPIPE, SIG_IGN)

func die(_ s: String, _ code: Int32 = 1) -> Never {
  FileHandle.standardError.write((s + "\n").data(using: .utf8)!)
  exit(code)
}
func addr(_ sel: AudioObjectPropertySelector, _ scope: AudioObjectPropertyScope = kAudioObjectPropertyScopeGlobal) -> AudioObjectPropertyAddress {
  AudioObjectPropertyAddress(mSelector: sel, mScope: scope, mElement: kAudioObjectPropertyElementMain)
}
let SYS = AudioObjectID(kAudioObjectSystemObject)

func ids(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector) -> [AudioObjectID] {
  var a = addr(sel)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(obj, &a, 0, nil, &size) == noErr, size > 0 else { return [] }
  var out = [AudioObjectID](repeating: 0, count: Int(size) / MemoryLayout<AudioObjectID>.size)
  guard AudioObjectGetPropertyData(obj, &a, 0, nil, &size, &out) == noErr else { return [] }
  return Array(out.prefix(Int(size) / MemoryLayout<AudioObjectID>.size))
}
func str(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector) -> String {
  var a = addr(sel)
  var v: Unmanaged<CFString>?
  var size = UInt32(MemoryLayout<Unmanaged<CFString>?>.size)
  let st = withUnsafeMutablePointer(to: &v) { AudioObjectGetPropertyData(obj, &a, 0, nil, &size, $0) }
  guard st == noErr, let s = v else { return "" }
  return s.takeRetainedValue() as String
}
func u32(_ obj: AudioObjectID, _ sel: AudioObjectPropertySelector) -> UInt32 {
  var a = addr(sel)
  var v: UInt32 = 0
  var size = UInt32(MemoryLayout<UInt32>.size)
  return AudioObjectGetPropertyData(obj, &a, 0, nil, &size, &v) == noErr ? v : 0
}
func outChannels(_ dev: AudioObjectID) -> Int {
  var a = addr(kAudioDevicePropertyStreamConfiguration, kAudioObjectPropertyScopeOutput)
  var size: UInt32 = 0
  guard AudioObjectGetPropertyDataSize(dev, &a, 0, nil, &size) == noErr, size > 0 else { return 0 }
  let raw = UnsafeMutableRawPointer.allocate(byteCount: Int(size), alignment: MemoryLayout<AudioBufferList>.alignment)
  defer { raw.deallocate() }
  guard AudioObjectGetPropertyData(dev, &a, 0, nil, &size, raw) == noErr else { return 0 }
  return UnsafeMutableAudioBufferListPointer(raw.assumingMemoryBound(to: AudioBufferList.self)).reduce(0) { $0 + Int($1.mNumberChannels) }
}
func kind(_ t: UInt32) -> String {
  switch t {
  case kAudioDeviceTransportTypeBuiltIn: return "builtin"
  case kAudioDeviceTransportTypeBluetooth, kAudioDeviceTransportTypeBluetoothLE: return "bluetooth"
  case kAudioDeviceTransportTypeUSB: return "usb"
  case kAudioDeviceTransportTypeHDMI, kAudioDeviceTransportTypeDisplayPort, kAudioDeviceTransportTypeThunderbolt: return "display"
  case kAudioDeviceTransportTypeAirPlay: return "airplay"
  case kAudioDeviceTransportTypeVirtual: return "virtual"
  case kAudioDeviceTransportTypeAggregate, kAudioDeviceTransportTypeAutoAggregate: return "aggregate"
  default: return "other"
  }
}
func printJSON(_ v: Any) {
  guard let d = try? JSONSerialization.data(withJSONObject: v, options: [.sortedKeys]) else { die("JSON にできませんでした") }
  print(String(data: d, encoding: .utf8)!)
}
func outputs() -> [(id: AudioObjectID, uid: String, name: String, kind: String)] {
  ids(SYS, kAudioHardwarePropertyDevices).filter { outChannels($0) > 0 }.map {
    ($0, str($0, kAudioDevicePropertyDeviceUID), str($0, kAudioObjectPropertyName), kind(u32($0, kAudioDevicePropertyTransportType)))
  }
}
func list() {
  let now = u32(SYS, kAudioHardwarePropertyDefaultOutputDevice)
  printJSON(outputs().map { ["uid": $0.uid, "name": $0.name, "kind": $0.kind, "now": $0.id == now] as [String: Any] })
}
func setOut(_ uid: String) {
  guard let d = outputs().first(where: { $0.uid == uid }) else { die("その出口はつながっていません", 2) }
  var a = addr(kAudioHardwarePropertyDefaultOutputDevice)
  var id = d.id
  let st = AudioObjectSetPropertyData(SYS, &a, 0, nil, UInt32(MemoryLayout<AudioObjectID>.size), &id)
  guard st == noErr else { die("出口を変えられませんでした（\(st)）", 3) }
  for _ in 0..<20 where u32(SYS, kAudioHardwarePropertyDefaultOutputDevice) != d.id { usleep(50_000) }
  list()
}
func procs() -> [(obj: AudioObjectID, pid: UInt32, bundle: String, out: Bool)] {
  ids(SYS, kAudioHardwarePropertyProcessObjectList).map {
    ($0, u32($0, kAudioProcessPropertyPID), str($0, kAudioProcessPropertyBundleID), u32($0, kAudioProcessPropertyIsRunningOutput) != 0)
  }
}
func targets() -> [AudioObjectID] {
  procs().filter { $0.bundle == TARGET || $0.bundle.hasPrefix(TARGET + ".") }.map { $0.obj }.sorted()
}


// ---- 声をじかに聞く（アプリとして開かれたとき） ----
final class Ear {
  let fd: Int32
  // つなぎ直す係（q）と、音を受けとる係（ioq）は別の順番待ちにする。同じにすると、止めるときにお互いを待って固まる（12/14 4:43 の試しで固まった）
  let q = DispatchQueue(label: "aichan-ear")
  let ioq = DispatchQueue(label: "aichan-ear-io")
  let lock = NSLock()
  var tap = AudioObjectID(kAudioObjectUnknown)
  var agg = AudioObjectID(kAudioObjectUnknown)
  var proc: AudioDeviceIOProcID?
  var objs: [AudioObjectID] = []
  var sum = 0.0
  var n = 0
  var heard = false
  var came = false
  var ticks = 0
  var timer: DispatchSourceTimer?
  init(_ fd: Int32) { self.fd = fd }

  func send(_ s: String) {
    let b = Array((s + "\n").utf8)
    if write(fd, b, b.count) < 0 { stop(); exit(0) }
  }
  func stop() {
    if let p = proc { AudioDeviceStop(agg, p); AudioDeviceDestroyIOProcID(agg, p) }
    proc = nil
    if agg != kAudioObjectUnknown { AudioHardwareDestroyAggregateDevice(agg) }
    agg = AudioObjectID(kAudioObjectUnknown)
    if tap != kAudioObjectUnknown { AudioHardwareDestroyProcessTap(tap) }
    tap = AudioObjectID(kAudioObjectUnknown)
  }
  // 音を消さず（unmuted）、Claude のアプリの音だけをそばで聞く。出口の機械は使わないので、出口を変えても続く
  func start() {
    stop()
    objs = targets()
    guard !objs.isEmpty else { return }
    let d = CATapDescription(stereoMixdownOfProcesses: objs)
    d.uuid = UUID()
    d.name = "aichan-ear"
    d.isPrivate = true
    d.muteBehavior = .unmuted
    var st = AudioHardwareCreateProcessTap(d, &tap)
    guard st == noErr else { send("EAR err tap \(st)"); return }
    let conf: [String: Any] = [
      kAudioAggregateDeviceNameKey: "aichan-ear",
      kAudioAggregateDeviceUIDKey: "aichan-ear-" + UUID().uuidString,
      kAudioAggregateDeviceIsPrivateKey: true,
      kAudioAggregateDeviceTapAutoStartKey: true,
      kAudioAggregateDeviceTapListKey: [[kAudioSubTapUIDKey: d.uuid.uuidString, kAudioSubTapDriftCompensationKey: true]],
    ]
    st = AudioHardwareCreateAggregateDevice(conf as CFDictionary, &agg)
    guard st == noErr else { send("EAR err aggregate \(st)"); stop(); return }
    st = AudioDeviceCreateIOProcIDWithBlock(&proc, agg, ioq) { [unowned self] _, data, _, _, _ in
      for b in UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: data)) {
        guard let p = b.mData?.assumingMemoryBound(to: Float32.self) else { continue }
        let c = Int(b.mDataByteSize) / MemoryLayout<Float32>.size
        var x = 0.0
        for i in 0..<c { let v = Double(p[i]); x += v * v }
        self.lock.lock()
        self.sum += x
        self.n += c
        self.lock.unlock()
      }
    }
    guard st == noErr, let p = proc else { send("EAR err ioproc \(st)"); stop(); return }
    st = AudioDeviceStart(agg, p)
    guard st == noErr else { send("EAR err start \(st)"); stop(); return }
    send("EAR start \(objs.count)")
  }
  func run() {
    q.async { self.start() }
    let t = DispatchSource.makeTimerSource(queue: q)
    t.schedule(deadline: .now() + 0.1, repeating: 0.1)
    t.setEventHandler { [unowned self] in
      self.ticks += 1
      self.lock.lock()
      let r = self.n > 0 ? (self.sum / Double(self.n)).squareRoot() : 0
      let got = self.n > 0
      self.sum = 0
      self.n = 0
      self.lock.unlock()
      // 音の流れが届き始めた・はじめて音が聞こえた、を1回ずつ知らせる（調べるため）
      if got, !self.came { self.came = true; self.send("EAR io") }
      if r > 0, !self.heard { self.heard = true; self.send("EAR sound") }
      self.send(r > 0 ? String(format: "RMS_level=%.1f", 20 * log10(r)) : "RMS_level=-inf")
      // 2秒ごとに、声を出す係が入れかわっていないかを見る。まだ一度も音が来ないときは、15秒ごとに聞き直す（許可をもらった直後のため）
      if self.ticks % 20 == 0, targets() != self.objs { self.start() } else if !self.heard, self.ticks % 150 == 0 { self.start() }
    }
    t.resume()
    timer = t
    dispatchMain()
  }
}

func sockAddr(_ path: String) -> sockaddr_un {
  var a = sockaddr_un()
  a.sun_family = sa_family_t(AF_UNIX)
  guard path.utf8.count < MemoryLayout.size(ofValue: a.sun_path) else { die("sock の名前が長すぎます") }
  withUnsafeMutableBytes(of: &a.sun_path) { $0.copyBytes(from: Array(path.utf8)) }
  return a
}
func withAddr<T>(_ a: sockaddr_un, _ f: (UnsafePointer<sockaddr>, socklen_t) -> T) -> T {
  var a = a
  return withUnsafePointer(to: &a) { $0.withMemoryRebound(to: sockaddr.self, capacity: 1) { f($0, socklen_t(MemoryLayout<sockaddr_un>.size)) } }
}

// 窓から呼ばれる側。自分のアプリを開き（許可はこのアプリにつく）、届いた行を標準出力へ流す。窓が閉じたら（標準出力が切れたら）終わる
func listen_() -> Never {
  let app = Bundle.main.bundlePath
  guard app.hasSuffix(".app") else { die("アプリの形で置いてください") }
  let dir = NSTemporaryDirectory() + "aichan-ear"
  mkdir(dir, 0o700)
  let path = dir + "/\(getpid()).sock"
  unlink(path)
  let s = socket(AF_UNIX, SOCK_STREAM, 0)
  guard s >= 0, withAddr(sockAddr(path), { bind(s, $0, $1) }) == 0, listen(s, 1) == 0 else { die("sock を作れませんでした") }
  chmod(path, 0o600)
  let p = Process()
  p.executableURL = URL(fileURLWithPath: "/usr/bin/open")
  p.arguments = ["-g", "-n", app, "--args", "tap", path]
  do { try p.run() } catch { unlink(path); die("アプリを開けませんでした") }
  p.waitUntilExit()
  guard p.terminationStatus == 0 else { unlink(path); die("アプリを開けませんでした（\(p.terminationStatus)）") }
  var pf = pollfd(fd: s, events: Int16(POLLIN), revents: 0)
  guard poll(&pf, 1, 30_000) == 1 else { unlink(path); die("アプリから返事がありませんでした") }
  let c = accept(s, nil, nil)
  unlink(path)
  guard c >= 0 else { die("アプリとつながりませんでした") }
  var rest = ""
  var buf = [UInt8](repeating: 0, count: 4096)
  while true {
    let k = read(c, &buf, buf.count)
    if k <= 0 { die("聞く係が終わりました", 0) }
    rest += String(decoding: buf[0..<k], as: UTF8.self)
    while let i = rest.firstIndex(of: "\n") {
      let line = String(rest[..<i])
      rest = String(rest[rest.index(after: i)...])
      let b = Array((line + "\n").utf8)
      if write(line.hasPrefix("RMS") ? 1 : 2, b, b.count) < 0 { exit(0) }
    }
  }
}
func tapMode(_ path: String) -> Never {
  let s = socket(AF_UNIX, SOCK_STREAM, 0)
  guard s >= 0, withAddr(sockAddr(path), { connect(s, $0, $1) }) == 0 else { die("窓とつながりませんでした") }
  let e = Ear(s)
  e.run()
  exit(0)
}

let args = CommandLine.arguments
switch args.count > 1 ? args[1] : "" {
case "list": list()
case "set":
  guard args.count == 3 else { die("使い方：aichan-ear set <uid>") }
  setOut(args[2])
case "procs":
  printJSON(procs().map { ["obj": $0.obj, "pid": $0.pid, "bundle": $0.bundle, "out": $0.out] as [String: Any] })
case "listen": listen_()
case "tap":
  guard args.count == 3 else { die("使い方：aichan-ear tap <sock>") }
  tapMode(args[2])
default: die("使い方：aichan-ear list | set <uid> | procs | listen")
}
