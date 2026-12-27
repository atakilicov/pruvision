import {
  takeMessages,
  type UsbInfo,
  type UsbMessage,
  type UsbNetwork,
  type UsbRequest,
  type UsbSettings,
} from './protocol';

/** Espressif's USB vendor ID: the ESP32-S3's built-in USB serial port. */
const ESPRESSIF = 0x303a;

const TIMEOUT_MS = { info: 2500, scan: 20000, set: 5000 } as const;

export class UsbError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** Setup over USB with a Physical Master through Web Serial (device-protocol.md §1.1). */
export class UsbDevice {
  private nextId = 1;
  private last: Promise<unknown> = Promise.resolve();
  private readonly waiting = new Map<
    number,
    { resolve: (m: UsbMessage) => void; reject: (e: Error) => void }
  >();
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private listening: Promise<void> = Promise.resolve();
  private closed = false;
  /** Called once when the port goes away (cable pulled, device restarted). */
  onLost: (() => void) | null = null;

  private constructor(private readonly port: SerialPort) {}

  static supported(): boolean {
    return typeof navigator !== 'undefined' && 'serial' in navigator;
  }

  /** Asks the admin to pick the device in the browser's port chooser. */
  static async choose(): Promise<UsbDevice> {
    const port = await navigator.serial!.requestPort({ filters: [{ usbVendorId: ESPRESSIF }] });
    return UsbDevice.open(port);
  }

  /** A device this page was already allowed to use, e.g. after it restarted; null if none is plugged in. */
  static async reopen(): Promise<UsbDevice | null> {
    const ports = await navigator.serial!.getPorts();
    const port = ports.find((p) => p.getInfo().usbVendorId === ESPRESSIF);
    if (!port) return null;
    try {
      return await UsbDevice.open(port);
    } catch {
      return null;
    }
  }

  private static async open(port: SerialPort): Promise<UsbDevice> {
    if (!port.readable) await port.open({ baudRate: 115200 });
    // Both lines low: DTR/RTS are wired to reset and boot mode on the ESP32-S3.
    await port.setSignals({ dataTerminalReady: false, requestToSend: false }).catch(() => {});
    const device = new UsbDevice(port);
    device.listening = device.listen();
    return device;
  }

  private async listen() {
    const decoder = new TextDecoder();
    let buffer = '';
    try {
      this.reader = this.port.readable!.getReader();
      for (;;) {
        const { value, done } = await this.reader.read();
        if (done) break;
        const { messages, rest } = takeMessages(buffer + decoder.decode(value, { stream: true }));
        buffer = rest.slice(-4096); // a log line without an end must not grow forever
        for (const message of messages) {
          const request = message.id === undefined ? undefined : this.waiting.get(message.id);
          if (!request) continue;
          this.waiting.delete(message.id!);
          request.resolve(message);
        }
      }
    } catch {
      // The port went away.
    } finally {
      this.reader?.releaseLock();
      this.reader = null;
      this.lose();
    }
  }

  private lose() {
    if (this.closed) return;
    this.closed = true;
    for (const { reject } of this.waiting.values()) reject(new UsbError('DISCONNECTED'));
    this.waiting.clear();
    this.port.close().catch(() => {});
    this.onLost?.();
  }

  /**
   * One request at a time: the device answers them in turn (a scan takes many
   * seconds), so a request's timeout must start when it is sent, not while it
   * waits behind another. It also keeps two writers off the port.
   */
  private request(body: UsbRequest): Promise<UsbMessage> {
    const next = this.last.then(() => this.send(body));
    this.last = next.catch(() => undefined);
    return next;
  }

  private async send(body: UsbRequest): Promise<UsbMessage> {
    if (this.closed) throw new UsbError('DISCONNECTED');
    const id = this.nextId++;
    const answer = new Promise<UsbMessage>((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      setTimeout(() => {
        if (this.waiting.delete(id)) reject(new UsbError('TIMEOUT'));
      }, TIMEOUT_MS[body.cmd]);
    });
    try {
      const writer = this.port.writable!.getWriter();
      try {
        await writer.write(new TextEncoder().encode(`${JSON.stringify({ ...body, id })}\n`));
      } finally {
        writer.releaseLock();
      }
    } catch (error) {
      this.waiting.delete(id);
      answer.catch(() => undefined);
      throw error;
    }
    const message = await answer;
    if (message.type === 'error') throw new UsbError(message.error);
    return message;
  }

  /** The device may be starting when the port opens, so a lost answer is asked again. */
  async info(attempts = 4): Promise<UsbInfo> {
    for (let attempt = 1; ; attempt++) {
      try {
        const message = await this.request({ cmd: 'info' });
        if (message.type === 'info') return message;
        throw new UsbError('UNEXPECTED');
      } catch (error) {
        if (!(error instanceof UsbError) || error.code !== 'TIMEOUT' || attempt >= attempts) throw error;
      }
    }
  }

  async scan(): Promise<UsbNetwork[]> {
    const message = await this.request({ cmd: 'scan' });
    return message.type === 'scan' ? message.networks : [];
  }

  /** Stores the settings; the device restarts right after answering. */
  async save(settings: UsbSettings): Promise<void> {
    await this.request({ cmd: 'set', ...settings });
  }

  async close() {
    this.closed = true;
    this.onLost = null;
    for (const { reject } of this.waiting.values()) reject(new UsbError('DISCONNECTED'));
    this.waiting.clear();
    await this.reader?.cancel().catch(() => {});
    await this.listening; // releases the reader, so the port can close
    await this.port.close().catch(() => {});
  }
}
