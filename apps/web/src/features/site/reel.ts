/**
 * Plays the device's film at any place, forwards or backwards, as fast as the screen draws.
 *
 * One file holds all pictures as H.264, colour (over black) above and matte below, in short
 * groups that each start with a whole picture (scripts/film/export_film.py). The browser's own
 * decoder unpacks the groups around the playhead. In every frame of the screen the picture that
 * is needed goes to the graphics card first, the others in what is left of a few milliseconds. File: header length (uint32), header (JSON), pictures.
 */
interface Header {
  codec: string;
  /** Decoder configuration (avcC), base64. */
  setup: string;
  width: number;
  height: number;
  group: number;
  sizes: number[];
}

/** Groups kept as textures: the one that is showing and its neighbours. */
const KEPT = 3;

const VERTEX = 'attribute vec2 p; varying vec2 at; void main() { at = .5 * p + .5; gl_Position = vec4(p, 0., 1.); }';
/** Colour and matte into one picture with transparency (premultiplied). */
const UNPACK = `precision highp float; varying vec2 at; uniform sampler2D one;
void main() {
  float a = texture2D(one, vec2(at.x, .5 + .5 * at.y)).g;
  a = clamp((a - .012) * 1.02, 0., 1.);
  gl_FragColor = vec4(min(texture2D(one, vec2(at.x, .5 * at.y)).rgb, vec3(a)), a);
}`;
/** Milliseconds per frame of the screen for pictures that are not needed yet. */
const SPARE_TIME = 3;
/** Between two pictures both are drawn, by how near they are. */
const SHOW = `precision highp float; varying vec2 at; uniform sampler2D one, two; uniform float part;
void main() { vec2 up = vec2(at.x, 1. - at.y); gl_FragColor = mix(texture2D(one, up), texture2D(two, up), part); }`;

export class Reel {
  private readonly stop = new AbortController();
  private readonly gl: WebGLRenderingContext;
  private readonly unpack: WebGLProgram;
  private readonly show: WebGLProgram;
  private readonly part: WebGLUniformLocation | null;
  private readonly source: WebGLTexture;
  private readonly target: WebGLFramebuffer;
  private header?: Header;
  private starts: number[] = [];
  private bytes = new Uint8Array();
  private loaded = 0;
  private decoder?: VideoDecoder;
  private failures = 0;
  /** Pictures by number: still with the decoder, and on the graphics card. A dropped group's textures are used again. */
  private readonly fresh = new Map<number, VideoFrame>();
  private readonly pictures = new Map<number, WebGLTexture>();
  private readonly spare: WebGLTexture[] = [];
  private readonly asked = new Set<number>();
  private wanted = 0;
  private ahead = 1;
  /** Pictures the playhead passes per frame of the screen. */
  private pace = 0;
  private drawn = '';
  private tick = 0;

  /** `onPicture` is called when the first picture is on the canvas, `onFail` when the film cannot be played here. */
  constructor(private readonly canvas: HTMLCanvasElement, url: string, private readonly onPicture: () => void, private readonly onFail: () => void) {
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, antialias: false, depth: false });
    if (!gl) throw new Error('No WebGL');
    this.gl = gl;
    this.unpack = this.program(UNPACK);
    this.show = this.program(SHOW);
    this.part = gl.getUniformLocation(this.show, 'part');
    gl.useProgram(this.show);
    gl.uniform1i(gl.getUniformLocation(this.show, 'two'), 1);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.source = this.texture();
    this.target = gl.createFramebuffer()!;
    canvas.addEventListener('webglcontextlost', () => this.fail(), { signal: this.stop.signal });
    this.load(url).catch(() => this.fail());
  }

  /** `at`: 0 is the first picture, 1 the last. Called once per frame of the screen while it moves. */
  seek(at: number) {
    const way = at - this.wanted;
    this.wanted = at;
    if (!this.header || this.stop.signal.aborted) return;
    if (way) this.ahead = Math.sign(way);
    this.pace = Math.abs(way) * (this.header.sizes.length - 1);
    this.fetch();
    this.draw();
  }

  /** Gives up: stops loading as well. */
  private fail() {
    if (this.stop.signal.aborted) return;
    this.stop.abort();
    this.onFail();
  }

  close() {
    this.stop.abort();
    cancelAnimationFrame(this.tick);
    if (this.decoder?.state !== 'closed') this.decoder?.close();
    this.decoder = undefined;
    for (const picture of this.fresh.values()) picture.close();
    this.fresh.clear();
    for (const texture of [...this.pictures.values(), ...this.spare, this.source]) this.gl.deleteTexture(texture);
    this.pictures.clear();
  }

  private async load(url: string) {
    const response = await fetch(url, { signal: this.stop.signal });
    if (!response.ok || !response.body) throw new Error(`Film: ${response.status}`);
    const reader = response.body.getReader();
    let start = new Uint8Array();
    let offset = 0;
    for (let step = await reader.read(); !step.done; step = await reader.read()) {
      if (this.header) {
        this.bytes.set(step.value, this.loaded);
        this.loaded += step.value.length;
      } else {
        const joined = new Uint8Array(start.length + step.value.length);
        joined.set(start);
        joined.set(step.value, start.length);
        start = joined;
        offset ||= start.length > 4 ? 4 + new DataView(start.buffer).getUint32(0, true) : 0;
        if (!offset || start.length < offset) continue;
        const header = JSON.parse(new TextDecoder().decode(start.subarray(4, offset))) as Header;
        let total = 0;
        this.starts = [0, ...header.sizes.map((size) => (total += size))];
        this.bytes = new Uint8Array(total);
        this.bytes.set(start.subarray(offset));
        this.loaded = start.length - offset;
        if (!(await VideoDecoder.isConfigSupported(this.config(header))).supported) throw new Error('Film: codec');
        if (this.stop.signal.aborted) return;
        this.canvas.width = header.width;
        this.canvas.height = header.height;
        this.header = header;
      }
      this.fetch();
    }
  }

  private config(header: Header): VideoDecoderConfig {
    return {
      codec: header.codec,
      codedWidth: header.width,
      codedHeight: header.height * 2,
      description: Uint8Array.from(atob(header.setup), (c) => c.charCodeAt(0)),
      optimizeForLatency: true,
    };
  }

  private get playhead() {
    return Math.min(1, Math.max(0, this.wanted)) * (this.header!.sizes.length - 1);
  }

  /** Unpacks the group at the playhead, then the next one on the way, then the one behind. */
  private fetch() {
    const { group, sizes } = this.header!;
    const here = Math.floor(this.playhead / group);
    for (const g of [here, here + this.ahead, here - this.ahead]) {
      if (this.asked.size > 1) return;
      const from = g * group;
      const to = Math.min(sizes.length, from + group);
      if (g < 0 || from >= sizes.length || this.asked.has(g) || this.has(from) || this.starts[to] > this.loaded) continue;
      this.asked.add(g);
      this.makeRoom(here);
      const decoder = this.ready();
      for (let n = from; n < to; n++) {
        decoder.decode(new EncodedVideoChunk({ type: n === from ? 'key' : 'delta', timestamp: n, data: this.bytes.subarray(this.starts[n], this.starts[n + 1]) }));
      }
      decoder.flush().then(
        () => {
          this.asked.delete(g);
          this.fetch();
        },
        () => {},
      );
    }
  }

  /** The decoder; a new one after the browser has taken it back (it does in a tab left in the background). */
  private ready() {
    if (this.decoder?.state === 'configured') return this.decoder;
    this.decoder = new VideoDecoder({
      output: (picture) => {
        if (this.stop.signal.aborted || this.has(picture.timestamp)) return picture.close();
        this.fresh.set(picture.timestamp, picture);
        this.later();
      },
      error: () => {
        this.asked.clear();
        if (++this.failures > 3) this.fail();
      },
    });
    this.decoder.configure(this.config(this.header!));
    return this.decoder;
  }

  private has(n: number) {
    return this.pictures.has(n) || this.fresh.has(n);
  }

  /** Drops the groups that are furthest away. */
  private makeRoom(here: number) {
    const { group } = this.header!;
    const groups = [...new Set([...this.pictures.keys(), ...this.fresh.keys()].map((n) => Math.floor(n / group)))].sort((a, b) => Math.abs(b - here) - Math.abs(a - here));
    for (const g of groups.slice(0, Math.max(0, groups.length + this.asked.size - KEPT))) {
      for (let n = g * group; n < (g + 1) * group; n++) {
        const texture = this.pictures.get(n);
        if (texture) this.spare.push(texture);
        this.pictures.delete(n);
        this.fresh.get(n)?.close();
        this.fresh.delete(n);
      }
    }
  }

  /** From the decoder to the graphics card. */
  private upload(n: number) {
    const picture = this.fresh.get(n);
    if (!picture) return;
    const { gl } = this;
    const { width, height } = this.header!;
    const texture = this.spare.pop() ?? this.texture(width, height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.source);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    picture.close();
    this.fresh.delete(n);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
    gl.viewport(0, 0, width, height);
    gl.useProgram(this.unpack);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.pictures.set(n, texture);
  }

  /** New pictures are looked at once per frame of the screen, not one by one. */
  private later() {
    this.tick ||= requestAnimationFrame(() => {
      this.tick = 0;
      this.pace = 0;
      this.draw();
    });
  }

  /** The two pictures around the playhead, one when it is fast; until they are there, the nearest. */
  private draw() {
    const start = performance.now();
    const at = this.playhead;
    let one = this.pace < 1 ? Math.floor(at) : Math.round(at);
    let two = this.pace < 1 ? Math.ceil(at) : one;
    if (!this.has(one) || !this.has(two)) {
      const near = [...this.pictures.keys(), ...this.fresh.keys()].reduce((a, b) => (Math.abs(b - at) < Math.abs(a - at) ? b : a), Infinity);
      if (near === Infinity) return;
      one = two = near;
    }
    this.upload(one);
    this.upload(two);
    const part = two - one && at - one;
    const picture = `${one}+${part.toFixed(2)}`;
    if (picture !== this.drawn) {
      const { gl } = this;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.pictures.get(two)!);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.pictures.get(one)!);
      gl.viewport(0, 0, this.canvas.width, this.canvas.height);
      gl.useProgram(this.show);
      gl.uniform1f(this.part, part);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (!this.drawn) this.onPicture();
      this.drawn = picture;
    }
    const waiting = [...this.fresh.keys()].sort((a, b) => Math.abs(a - at) - Math.abs(b - at));
    while (waiting.length && performance.now() - start < SPARE_TIME) this.upload(waiting.shift()!);
    if (waiting.length) this.later();
  }

  private texture(width = 0, height = 0) {
    const { gl } = this;
    const texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
    for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, name, gl.LINEAR);
    if (width) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    return texture;
  }

  private program(fragment: string) {
    const { gl } = this;
    const made = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(made, shader);
    }
    gl.bindAttribLocation(made, 0, 'p');
    gl.linkProgram(made);
    return made;
  }
}
