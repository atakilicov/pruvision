package app.pruvision.bleadvertiser

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothManager
import android.bluetooth.le.AdvertiseCallback
import android.bluetooth.le.AdvertiseData
import android.bluetooth.le.AdvertiseSettings
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import android.os.ParcelUuid
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Queues
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.util.UUID

class ServiceDataRecord : Record {
  @Field val uuid: String = ""
  @Field val data: String = ""
}

class ScanResponseRecord : Record {
  @Field val serviceUuids: List<String> = emptyList()
  @Field val serviceData: List<ServiceDataRecord> = emptyList()
}

class ManufacturerDataRecord : Record {
  @Field val companyId: Int = 0
  @Field val data: String = ""
}

class AdvertisingPayload : Record {
  @Field val serviceUuids: List<String> = emptyList()
  @Field val localName: String? = null
  @Field val serviceData: List<ServiceDataRecord> = emptyList()
  @Field val manufacturerData: ManufacturerDataRecord? = null
  @Field val scanResponse: ScanResponseRecord? = null
}

class AdvertisingOptions : Record {
  @Field val mode: String? = null
  @Field val txPower: String? = null
}

class BleAdvertiserModule : Module() {
  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val adapter: BluetoothAdapter?
    get() = (context.getSystemService(Context.BLUETOOTH_SERVICE) as BluetoothManager?)?.adapter

  // Touched only from the main thread, where AdvertiseCallback is delivered.
  private var running: AdvertiseCallback? = null

  private val stateReceiver = object : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
      val state = intent.getIntExtra(BluetoothAdapter.EXTRA_STATE, BluetoothAdapter.ERROR)
      sendEvent("onStateChange", mapOf("state" to stateName(state)))
    }
  }

  override fun definition() = ModuleDefinition {
    Name("BleAdvertiser")

    Events("onStateChange")

    OnCreate {
      ContextCompat.registerReceiver(
        context,
        stateReceiver,
        IntentFilter(BluetoothAdapter.ACTION_STATE_CHANGED),
        ContextCompat.RECEIVER_NOT_EXPORTED
      )
    }

    OnDestroy {
      stopRunning()
      runCatching { context.unregisterReceiver(stateReceiver) }
    }

    AsyncFunction("prepare") {
      currentState()
    }

    AsyncFunction("start") { payload: AdvertisingPayload, options: AdvertisingOptions?, promise: Promise ->
      start(payload, options, promise)
    }.runOnQueue(Queues.MAIN)

    AsyncFunction("stop") {
      stopRunning()
    }.runOnQueue(Queues.MAIN)
  }

  private fun currentState(): String {
    if (!context.packageManager.hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE)) return "unsupported"
    val adapter = adapter ?: return "unsupported"
    if (!hasAdvertisePermission()) return "unauthorized"
    if (!adapter.isEnabled) return "poweredOff"
    if (adapter.bluetoothLeAdvertiser == null) return "unsupported"
    return "poweredOn"
  }

  @SuppressLint("MissingPermission") // checked by currentState()
  private fun start(payload: AdvertisingPayload, options: AdvertisingOptions?, promise: Promise) {
    val state = currentState()
    if (state != "poweredOn") {
      promise.reject("ERR_BLUETOOTH_${state.uppercase()}", "Bluetooth is $state", null)
      return
    }
    val data: AdvertiseData
    val scanResponse: AdvertiseData?
    try {
      data = buildData(payload.serviceUuids, payload.serviceData, payload.manufacturerData)
      scanResponse = payload.scanResponse?.let { buildData(it.serviceUuids, it.serviceData, null) }
    } catch (e: IllegalArgumentException) {
      promise.reject("ERR_INVALID_PAYLOAD", e.message, e)
      return
    }
    val settings = AdvertiseSettings.Builder()
      .setAdvertiseMode(
        when (options?.mode) {
          "lowPower" -> AdvertiseSettings.ADVERTISE_MODE_LOW_POWER
          "balanced" -> AdvertiseSettings.ADVERTISE_MODE_BALANCED
          else -> AdvertiseSettings.ADVERTISE_MODE_LOW_LATENCY
        }
      )
      .setTxPowerLevel(
        when (options?.txPower) {
          "ultraLow" -> AdvertiseSettings.ADVERTISE_TX_POWER_ULTRA_LOW
          "low" -> AdvertiseSettings.ADVERTISE_TX_POWER_LOW
          "medium" -> AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM
          else -> AdvertiseSettings.ADVERTISE_TX_POWER_HIGH
        }
      )
      .setConnectable(false)
      .setTimeout(0)
      .build()

    val advertiser = adapter?.bluetoothLeAdvertiser
    if (advertiser == null) {
      promise.reject("ERR_BLUETOOTH_UNSUPPORTED", "This phone cannot advertise", null)
      return
    }
    stopRunning()
    val callback = object : AdvertiseCallback() {
      override fun onStartSuccess(settingsInEffect: AdvertiseSettings) {
        promise.resolve(null)
      }

      override fun onStartFailure(errorCode: Int) {
        if (running === this) running = null
        promise.reject("ERR_ADVERTISE_FAILED", failureName(errorCode), null)
      }
    }
    running = callback
    if (scanResponse != null) {
      advertiser.startAdvertising(settings, data, scanResponse, callback)
    } else {
      advertiser.startAdvertising(settings, data, callback)
    }
  }

  @SuppressLint("MissingPermission")
  private fun stopRunning() {
    val callback = running ?: return
    running = null
    if (hasAdvertisePermission()) {
      runCatching { adapter?.bluetoothLeAdvertiser?.stopAdvertising(callback) }
    }
  }

  private fun buildData(
    serviceUuids: List<String>,
    serviceData: List<ServiceDataRecord>,
    manufacturerData: ManufacturerDataRecord?,
  ): AdvertiseData {
    val builder = AdvertiseData.Builder()
      .setIncludeDeviceName(false)
      .setIncludeTxPowerLevel(false)
    serviceUuids.forEach { builder.addServiceUuid(ParcelUuid(UUID.fromString(it))) }
    serviceData.forEach { builder.addServiceData(ParcelUuid(UUID.fromString(it.uuid)), hexToBytes(it.data)) }
    manufacturerData?.let { builder.addManufacturerData(it.companyId, hexToBytes(it.data)) }
    return builder.build()
  }

  private fun hasAdvertisePermission(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.S ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_ADVERTISE) ==
      PackageManager.PERMISSION_GRANTED

  private fun stateName(state: Int): String = when (state) {
    BluetoothAdapter.STATE_ON -> "poweredOn"
    BluetoothAdapter.STATE_OFF -> "poweredOff"
    BluetoothAdapter.STATE_TURNING_ON, BluetoothAdapter.STATE_TURNING_OFF -> "resetting"
    else -> "unknown"
  }

  private fun failureName(code: Int): String = when (code) {
    AdvertiseCallback.ADVERTISE_FAILED_DATA_TOO_LARGE -> "DATA_TOO_LARGE"
    AdvertiseCallback.ADVERTISE_FAILED_TOO_MANY_ADVERTISERS -> "TOO_MANY_ADVERTISERS"
    AdvertiseCallback.ADVERTISE_FAILED_ALREADY_STARTED -> "ALREADY_STARTED"
    AdvertiseCallback.ADVERTISE_FAILED_FEATURE_UNSUPPORTED -> "FEATURE_UNSUPPORTED"
    else -> "INTERNAL_ERROR"
  }

  private fun hexToBytes(hex: String): ByteArray {
    require(hex.length % 2 == 0 && hex.all { it.isDigit() || it.lowercaseChar() in 'a'..'f' }) { "Not hex: $hex" }
    return ByteArray(hex.length / 2) { hex.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
  }
}
