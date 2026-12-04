#!/usr/bin/env python3
"""Raspberry Pi evdev -> local WebSocket. --demo works without Bluetooth."""
import argparse
import asyncio
import json
import math
import sys
import time

from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed
from balance import balance_sample

sample = {"type": "balance", "x": 0, "y": 0, "weight": 0, "connected": False}


async def read_board(device_path):
    global sample
    try:
        from evdev import InputDevice, ecodes, list_devices
    except ImportError:
        raise SystemExit("evdev fehlt. Auf dem Pi: pip install -r bridge/requirements.txt")
    axes = [ecodes.ABS_HAT0X, ecodes.ABS_HAT0Y,
            ecodes.ABS_HAT1X, ecodes.ABS_HAT1Y]
    while True:
        device = None
        try:
            if device_path:
                device = InputDevice(device_path)
            else:
                for path in list_devices():
                    candidate = InputDevice(path)
                    if "balance board" in candidate.name.lower():
                        device = candidate
                        break
                    candidate.close()
            if device is None:
                raise OSError("Kein Balance Board gefunden. Bluetooth-Verbindung prüfen.")
            print(f"Board: {device.path} — {device.name}", flush=True)
            values = [device.absinfo(code).value for code in axes]
            sample = balance_sample(values)
            async for event in device.async_read_loop():
                if event.type == ecodes.EV_ABS and event.code in axes:
                    values[axes.index(event.code)] = event.value
                elif event.type == ecodes.EV_SYN and event.code == ecodes.SYN_REPORT:
                    # Read the kernel snapshot, also recovering after dropped events.
                    values = [device.absinfo(code).value for code in axes]
                    sample = balance_sample(values)
        except (OSError, PermissionError, AttributeError) as error:
            sample = {"type": "balance", "connected": False, "x": 0, "y": 0, "weight": 0}
            print(f"{error} Neuer Versuch in 3 s. Bei Zugriff verweigert: input-Gruppe prüfen.", flush=True)
            await asyncio.sleep(3)
        finally:
            if device:
                device.close()


async def demo():
    global sample
    start = time.monotonic()
    while True:
        t = time.monotonic() - start
        sample = {"type": "balance", "connected": True, "demo": True,
                  "x": math.sin(t * .7) * .2, "y": math.cos(t * .5) * .2,
                  "weight": 75.0}
        await asyncio.sleep(1 / 60)


async def stream(websocket):
    try:
        while True:
            await websocket.send(json.dumps(sample, allow_nan=False))
            await asyncio.sleep(1 / 60)
    except ConnectionClosed:
        pass


async def main(args):
    # No incoming commands, no shell execution, loopback binding by default.
    async with serve(stream, args.host, args.port, max_size=1024):
        print(f"Board-Brücke: ws://{args.host}:{args.port} ({'DEMO' if args.demo else 'ECHTES BOARD'})", flush=True)
        await (demo() if args.demo else read_board(args.device))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--demo", action="store_true", help="Testsignal ohne Board")
    parser.add_argument("--device", help="evdev-Pfad, z. B. /dev/input/event7")
    parser.add_argument("--host", default="127.0.0.1", help="Für LAN explizit 0.0.0.0 angeben")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    if not args.demo and sys.platform != "linux":
        parser.error("Das echte Board benötigt Linux mit hid-wiimote. Hier ist --demo möglich.")
    try:
        asyncio.run(main(args))
    except KeyboardInterrupt:
        pass
