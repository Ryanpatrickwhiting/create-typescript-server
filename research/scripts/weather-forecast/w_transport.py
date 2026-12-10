"""Shared request budget, disk floor and progress ledger for Test W."""
from datetime import datetime
from pathlib import Path
import shutil

import wf_http


DATA = wf_http.DATA / "test-w"
PROGRESS = Path(__file__).resolve().parents[3] / ".holding/weather-test-progress.log"
MIN_FREE = 10.5 * 1024 ** 3


def progress(message):
    PROGRESS.parent.mkdir(parents=True, exist_ok=True)
    with PROGRESS.open("a", encoding="utf-8") as out:
        out.write(f"{datetime.now():%H:%M:%S} {message}\n")


def check_disk():
    free = shutil.disk_usage(DATA.anchor).free
    if free < MIN_FREE:
        progress(f"disk stopped pulls at {free} bytes free")
        raise RuntimeError(f"C: has only {free} bytes free")
    return free


def get(url, params=None, headers=None, timeout=45, *, stream=False):
    DATA.mkdir(exist_ok=True, parents=True)
    check_disk()
    return wf_http.get(url, params, headers, timeout, stream=stream, data=DATA, limit=12000)
