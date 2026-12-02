import CoreBluetooth
import ExpoModulesCore

struct ServiceDataRecord: Record {
  @Field var uuid: String = ""
  @Field var data: String = ""
}

struct ScanResponseRecord: Record {
  @Field var serviceUuids: [String] = []
  @Field var serviceData: [ServiceDataRecord] = []
}

struct ManufacturerDataRecord: Record {
  @Field var companyId: Int = 0
  @Field var data: String = ""
}

struct AdvertisingPayload: Record {
  @Field var serviceUuids: [String] = []
  @Field var localName: String?
  @Field var serviceData: [ServiceDataRecord] = []
  @Field var manufacturerData: ManufacturerDataRecord?
  @Field var scanResponse: ScanResponseRecord?
}

// iOS ignores interval and power settings; the record exists so the JS call shape matches Android.
struct AdvertisingOptions: Record {
  @Field var mode: String?
  @Field var txPower: String?
}

public class BleAdvertiserModule: Module {
  private lazy var advertiser = Advertiser { [weak self] state in
    self?.sendEvent("onStateChange", ["state": state])
  }

  public func definition() -> ModuleDefinition {
    Name("BleAdvertiser")

    Events("onStateChange")

    AsyncFunction("prepare") { (promise: Promise) in
      self.advertiser.prepare(promise)
    }

    AsyncFunction("start") { (payload: AdvertisingPayload, _: AdvertisingOptions?, promise: Promise) in
      // CoreBluetooth advertises only local names and service UUIDs (CBPeripheralManager.startAdvertising).
      if !payload.serviceData.isEmpty || payload.manufacturerData != nil || payload.scanResponse != nil {
        promise.reject("ERR_SERVICE_DATA_UNSUPPORTED", "iOS can advertise only service UUIDs and a local name")
        return
      }
      var uuids: [CBUUID] = []
      for text in payload.serviceUuids {
        guard UUID(uuidString: text) != nil else {
          promise.reject("ERR_INVALID_UUID", "Not a 128-bit UUID: \(text)")
          return
        }
        uuids.append(CBUUID(string: text))
      }
      var data: [String: Any] = [CBAdvertisementDataServiceUUIDsKey: uuids]
      if let name = payload.localName {
        data[CBAdvertisementDataLocalNameKey] = name
      }
      self.advertiser.start(data, promise)
    }

    AsyncFunction("stop") {
      self.advertiser.stop()
    }

    OnDestroy {
      self.advertiser.stop()
    }
  }
}

/// Owns the CBPeripheralManager. All state is touched only on `queue`.
final class Advertiser: NSObject, CBPeripheralManagerDelegate {
  private let queue = DispatchQueue(label: "app.pruvision.bleadvertiser")
  private let onState: (String) -> Void
  private var manager: CBPeripheralManager?
  private var stateWaiters: [Promise] = []
  private var pending: (data: [String: Any], promise: Promise)?

  init(onState: @escaping (String) -> Void) {
    self.onState = onState
  }

  func prepare(_ promise: Promise) {
    queue.async {
      let manager = self.ensureManager()
      if manager.state == .unknown || manager.state == .resetting {
        self.stateWaiters.append(promise)
      } else {
        promise.resolve(Self.name(of: manager.state))
      }
    }
  }

  func start(_ data: [String: Any], _ promise: Promise) {
    queue.async {
      let manager = self.ensureManager()
      if manager.isAdvertising {
        manager.stopAdvertising()
      }
      self.pending?.promise.reject("ERR_SUPERSEDED", "A newer advertisement replaced this one")
      self.pending = (data, promise)
      switch manager.state {
      case .poweredOn:
        manager.startAdvertising(data)
      case .unknown, .resetting:
        break // started in peripheralManagerDidUpdateState
      default:
        self.failPending(state: manager.state)
      }
    }
  }

  func stop() {
    queue.async {
      self.pending?.promise.reject("ERR_STOPPED", "Advertising was stopped")
      self.pending = nil
      self.manager?.stopAdvertising()
    }
  }

  func peripheralManagerDidUpdateState(_ peripheral: CBPeripheralManager) {
    let state = Self.name(of: peripheral.state)
    onState(state)
    if peripheral.state != .unknown && peripheral.state != .resetting {
      stateWaiters.forEach { $0.resolve(state) }
      stateWaiters.removeAll()
    }
    guard let pending else { return }
    switch peripheral.state {
    case .poweredOn:
      if !peripheral.isAdvertising {
        peripheral.startAdvertising(pending.data)
      }
    case .unknown, .resetting:
      break
    default:
      failPending(state: peripheral.state)
    }
  }

  func peripheralManagerDidStartAdvertising(_ peripheral: CBPeripheralManager, error: Error?) {
    guard let pending else { return }
    self.pending = nil
    if let error {
      pending.promise.reject("ERR_ADVERTISE_FAILED", error.localizedDescription)
    } else {
      pending.promise.resolve()
    }
  }

  private func ensureManager() -> CBPeripheralManager {
    if let manager { return manager }
    let created = CBPeripheralManager(
      delegate: self,
      queue: queue,
      options: [CBPeripheralManagerOptionShowPowerAlertKey: false]
    )
    manager = created
    return created
  }

  private func failPending(state: CBManagerState) {
    pending?.promise.reject("ERR_BLUETOOTH_\(Self.name(of: state).uppercased())", "Bluetooth is \(Self.name(of: state))")
    pending = nil
  }

  private static func name(of state: CBManagerState) -> String {
    switch state {
    case .poweredOn: return "poweredOn"
    case .poweredOff: return "poweredOff"
    case .unauthorized: return "unauthorized"
    case .unsupported: return "unsupported"
    case .resetting: return "resetting"
    default: return "unknown"
    }
  }
}
