#!/usr/bin/env python3
"""主动读取本机 Chrome 里千帆助手的最新配置/日志/分析事件（只读）。

不依赖用户复制：把扩展的 Local Extension Settings LevelDB 复制到临时目录，
用随仓库附带的 ccl_leveldb 读取最新 `config` 记录。只写临时目录；不改 Chrome。

用法：
  python scripts/live_data.py
  python scripts/live_data.py --json-out C:/tmp/qianfan-live.json
"""
from __future__ import annotations

import argparse
import json
import os
import shutil
import sys
import tempfile
import time
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts" / "vendor"))
import ccl_leveldb  # noqa: E402

DEFAULT_EXTENSION_ID = "deabnjappdlfdjgkmkfopkgichocdjdn"
TZ = timezone(timedelta(hours=8))


def local_time(ms: float) -> str:
    return datetime.fromtimestamp(ms / 1000, TZ).strftime("%Y-%m-%d %H:%M:%S")


def read_latest_config(user_data_dir: Path, extension_id: str):
    src = user_data_dir / "Default" / "Local Extension Settings" / extension_id
    if not src.is_dir():
        raise SystemExit(f"找不到扩展本地存储：{src}")
    tmp = Path(tempfile.mkdtemp(prefix="qf-live-"))
    try:
        # Read a snapshot copy. Chrome may have the DB open; never touch the original.
        for f in src.iterdir():
            if f.is_file():
                try:
                    shutil.copy2(f, tmp / f.name)
                except OSError:
                    pass
        with ccl_leveldb.RawLevelDb(tmp) as db:
            recs = [
                r
                for r in db.iterate_records_raw(reverse=True)
                if r.state.name == "Live" and (r.key or b"").startswith(b"config")
            ]
        if not recs:
            raise SystemExit("没有找到 config 记录。")
        rec = max(recs, key=lambda r: r.seq)
        return json.loads(rec.value), rec.seq
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def summarize(cfg: dict, seq: int) -> dict:
    events = cfg.get("analytics") or []
    logs = cfg.get("logs") or []
    ledger = list((cfg.get("ledger") or {}).values())
    last_event = max((e.get("at", 0) for e in events), default=0)
    by_type = Counter(e.get("type") for e in events)
    return {
        "seq": seq,
        "read_at": datetime.now(TZ).strftime("%Y-%m-%d %H:%M:%S"),
        "analytics": len(events),
        "logs": len(logs),
        "ledger": len(ledger),
        "platformTotals": len(cfg.get("platformTotals") or {}),
        "last_event": local_time(last_event) if last_event else None,
        "event_types": dict(by_type),
        "last_ledger": ledger[-3:],
        "recent_logs": logs[:15],
    }


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="读取千帆助手最新本地配置（只读）")
    ap.add_argument("--user-data-dir", default=os.path.join(
        os.environ.get("LOCALAPPDATA", os.path.expanduser("~")), "Google", "Chrome", "User Data"
    ))
    ap.add_argument("--extension-id", default=DEFAULT_EXTENSION_ID)
    ap.add_argument("--json-out", help="把最新 config 完整 JSON 写到这个文件")
    args = ap.parse_args(argv)

    cfg, seq = read_latest_config(Path(args.user_data_dir), args.extension_id)
    info = summarize(cfg, seq)
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(info, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
