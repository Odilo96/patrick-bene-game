"""Run with the bridge's venv Python; exercises a real WebSocket connection."""
import asyncio
import json
from pathlib import Path
import subprocess
import sys

from websockets.asyncio.client import connect


async def check():
    root = Path(__file__).resolve().parents[1]
    process = subprocess.Popen([sys.executable, str(root / 'bridge/board_bridge.py'),
                                '--demo', '--port', '9876'], stdout=subprocess.DEVNULL)
    try:
        for attempt in range(30):
            try:
                async with connect('ws://127.0.0.1:9876', open_timeout=1) as socket:
                    samples = [json.loads(await asyncio.wait_for(socket.recv(), 2))
                               for _ in range(20)]
                    assert all(s['connected'] and s['demo'] and s['weight'] == 75
                               and -1 <= s['x'] <= 1 and -1 <= s['y'] <= 1 for s in samples)
                    assert samples[0]['x'] != samples[-1]['x']
                    print('PASS: Python demo bridge streams changing balance data over WebSocket.')
                    return
            except OSError:
                if attempt == 29:
                    raise
                await asyncio.sleep(.1)
    finally:
        process.terminate()
        process.wait(timeout=5)


asyncio.run(check())
