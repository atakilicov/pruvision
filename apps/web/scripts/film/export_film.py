"""Compresses the rendered film for the web:
python3 export_film.py <pictures dir, 289 frames> <still.png> <desk.png> <out dir>

film-large.bin and film-small.bin (phones) hold the whole film for src/features/site/reel.ts:
the pictures and one more between every two (ffmpeg follows the motion), as H.264 without B-frames
in groups of 8, colour over black above and the matte below, behind a JSON header. device.webp is the closed device as a sharper still, device-open.webp the open one,
device-angle.webp a turned one and desk.webp the device on its stand, both cropped. Needs ffmpeg."""
import base64
import json
import struct
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from threading import Thread

import numpy as np
from PIL import Image

film, still, desk, out = Path(sys.argv[1]), sys.argv[2], sys.argv[3], Path(sys.argv[4])
GROUP = 8
pictures = sorted(film.glob("[0-9]*.png"))


def stacked(path):
    """Colour over black above, matte below."""
    pixels = np.asarray(Image.open(path).convert("RGBa"))
    return np.concatenate([pixels[..., :3], np.repeat(pixels[..., 3:], 3, 2)])


def raw(width, height):
    return ["-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{width}x{height}"]


def between(first, last):
    """The pictures between each two of pictures[first:last + 1], guessed from the motion. Returned as PNG to save memory."""
    height, width = stacked(pictures[0]).shape[:2]
    follow = "minterpolate=fps=20:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:me=umh:mb_size=16:search_param=32:vsbmc=1:scd=none"
    ffmpeg = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-threads", "1", *raw(width, height), "-framerate", "10", "-i", "-", "-vf", follow, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
                              stdin=subprocess.PIPE, stdout=subprocess.PIPE)

    def feed():
        for n in range(first - 2, last + 4):
            ffmpeg.stdin.write(stacked(pictures[min(max(n, 0), len(pictures) - 1)]).tobytes())
        ffmpeg.stdin.close()

    feeding = Thread(target=feed)
    feeding.start()
    wanted = {2 * (n - first + 2) + 1 for n in range(first, last)}
    guessed, k = [], 0
    while picture := ffmpeg.stdout.read(width * height * 3):
        if k in wanted:
            png = BytesIO()
            Image.frombytes("RGB", (width, height), picture).save(png, "png", compress_level=1)
            guessed.append(png)
        k += 1
    feeding.join()
    if ffmpeg.wait() or len(guessed) != last - first:
        sys.exit("ffmpeg failed")
    return guessed


class Pack:
    """One film file, written picture by picture."""

    def __init__(self, name, width, quality, folder):
        self.name, self.width, self.height, self.video, self.count = name, width, width * 3 // 4, f"{folder}/{name}.mp4", 0
        self.ffmpeg = subprocess.Popen([
            "ffmpeg", "-y", "-loglevel", "error", *raw(width, 2 * self.height), "-r", "30", "-i", "-",
            "-vf", "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
            "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "iec61966-2-1", "-color_range", "tv",
            "-c:v", "libx264", "-preset", "slow", "-threads", "3", "-profile:v", "high", "-bf", "0", "-refs", "2", "-crf", str(quality),
            "-g", str(GROUP), "-keyint_min", str(GROUP), "-sc_threshold", "0", self.video], stdin=subprocess.PIPE)

    def add(self, pixels):
        if pixels.shape[1] != self.width:
            pixels = np.asarray(Image.fromarray(pixels).resize((self.width, 2 * self.height), Image.LANCZOS))
        self.ffmpeg.stdin.write(pixels.tobytes())
        self.count += 1

    def finish(self):
        self.ffmpeg.stdin.close()
        if self.ffmpeg.wait():
            sys.exit("ffmpeg failed")
        data = Path(self.video).read_bytes()
        packets = json.loads(subprocess.check_output(["ffprobe", "-v", "error", "-show_packets", "-select_streams", "v", "-of", "json", self.video]))["packets"]
        at = data.index(b"avcC") + 4
        setup = data[at:at + struct.unpack(">I", data[at - 8:at - 4])[0] - 8]
        assert len(packets) == self.count and all((p["flags"][0] == "K") == (i % GROUP == 0) for i, p in enumerate(packets))
        header = json.dumps({"codec": "avc1." + setup[1:4].hex(), "setup": base64.b64encode(setup).decode(), "width": self.width, "height": self.height,
                             "group": GROUP, "sizes": [int(p["size"]) for p in packets]}, separators=(",", ":")).encode()
        body = b"".join(data[int(p["pos"]):int(p["pos"]) + int(p["size"])] for p in packets)
        (out / self.name).write_bytes(struct.pack("<I", len(header)) + header + body)


def crop(source, margin, square=False):
    x0, y0, x1, y1 = source.getchannel("A").getbbox()
    if square:
        side, cx, cy = max(x1 - x0, y1 - y0) + 2 * margin, (x0 + x1) // 2, (y0 + y1) // 2
        return source.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2))
    return source.crop((x0 - margin, y0 - margin, x1 + margin, y1 + margin))


with tempfile.TemporaryDirectory() as folder, ThreadPoolExecutor(3) as pool:
    films = [Pack("film-large.bin", 1280, 25, folder), Pack("film-small.bin", 800, 27, folder)]
    parts = [(n, min(n + 12, len(pictures) - 1)) for n in range(0, len(pictures) - 1, 12)]
    waiting = [pool.submit(between, *part) for part in parts[:3]]
    for i, (first, last) in enumerate(parts):
        guessed = waiting.pop(0).result()
        if i + 3 < len(parts):
            waiting.append(pool.submit(between, *parts[i + 3]))
        for n in range(first, last):
            for pixels in (stacked(pictures[n]), np.asarray(Image.open(guessed[n - first]))):
                for one in films:
                    one.add(pixels)
    for one in films:
        one.add(stacked(pictures[-1]))
        one.finish()
Image.open(still).resize((1800, 1350), Image.LANCZOS).save(out / "device.webp", quality=88, method=6)
part = (len(pictures) - 1) / 72
Image.open(pictures[round(42 * part)]).save(out / "device-open.webp", quality=80, method=6, alpha_quality=90)
crop(Image.open(pictures[round(17 * part)]), 12, square=True).save(out / "device-angle.webp", quality=86, method=6)
stand = crop(Image.open(desk), 12)
stand.resize((1100, round(1100 * stand.height / stand.width)), Image.LANCZOS).save(out / "desk.webp", quality=86, method=6)
