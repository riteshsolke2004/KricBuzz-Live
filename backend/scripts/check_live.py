"""Run against a local HTTP origin or pass an HTTPS origin as the first argument."""
import asyncio
import json
import sys
import time
from datetime import datetime

import httpx
import websockets


async def run(origin):
    async with httpx.AsyncClient() as api:
        snapshot = (await api.get(origin + "/api/matches/demo")).raise_for_status().json()
    start = snapshot["lastSequenceNumber"]
    url = origin.replace("http", "ws", 1) + "/ws?matchId=demo&since="
    ready = asyncio.Barrier(50)

    async def fan():
        async with websockets.connect(url + str(start), proxy=None) as ws:
            while json.loads(await ws.recv())["type"] != "replay_complete":
                pass
            await ready.wait()
            seen = []
            while len(seen) < 4:
                msg = json.loads(await ws.recv())
                if msg["type"] == "ball":
                    delay = time.time() - datetime.fromisoformat(msg["timestamp"]).timestamp()
                    seen.append((msg["seq"], delay))
            return seen

    rows = await asyncio.gather(*(fan() for _ in range(50)))
    seqs = [n for n, _ in rows[0]]
    assert seqs == list(range(seqs[0], seqs[0] + 4))
    assert all([n for n, _ in row] == seqs for row in rows)
    worst = max(delay for row in rows for _, delay in row)
    print(f"50 sockets, sequences {seqs}, worst server timestamp to receipt {worst*1000:.1f} ms")
    assert 0 <= worst < 1
    async with websockets.connect(url + str(seqs[0]), proxy=None) as ws:
        replay = []
        while True:
            msg = json.loads(await ws.recv())
            if msg["type"] == "ball":
                replay.append(msg["seq"])
            if msg["type"] == "replay_complete":
                break
        assert replay[:3] == seqs[1:]
        assert replay == list(range(seqs[0] + 1, replay[-1] + 1))
        print("Ordered reconnect replay:", replay)


if __name__ == "__main__":
    origin = sys.argv[1].rstrip("/") if len(sys.argv) > 1 else "http://127.0.0.1:8011"
    asyncio.run(asyncio.wait_for(run(origin), timeout=35))
