"""Zero-dependency live smoke check for the AgriPulse local Docker Compose stack."""

import json
import os
import sys
import urllib.error
import urllib.request

BACKEND_PORT = os.environ.get("BACKEND_PORT", "8010")
SIMULATOR_PORT = os.environ.get("SIMULATOR_PORT", "8011")
FRONTEND_PORT = os.environ.get("FRONTEND_PORT", "3001")

CHECKS = [
    ("Backend Health", f"http://localhost:{BACKEND_PORT}/health"),
    ("Simulator Health", f"http://localhost:{SIMULATOR_PORT}/health"),
    ("Simulator Devices", f"http://localhost:{SIMULATOR_PORT}/api/v1/devices"),
    ("Backend Latest Telemetry", f"http://localhost:{BACKEND_PORT}/api/v1/telemetry/latest"),
    ("Frontend Root", f"http://localhost:{FRONTEND_PORT}/"),
]


def check_url(name: str, url: str) -> bool:
    req = urllib.request.Request(url, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            status = resp.status
            body = resp.read().decode("utf-8", errors="replace")
            if status != 200:
                print(f"[FAIL] {name} ({url}) -> HTTP {status}")
                return False
            if url.endswith("/api/v1/devices"):
                devices = json.loads(body)
                print(f"[PASS] {name} -> HTTP 200 ({len(devices)} devices)")
            elif url.endswith("/api/v1/telemetry/latest"):
                latest = json.loads(body)
                print(f"[PASS] {name} -> HTTP 200 ({len(latest)} readings)")
            else:
                print(f"[PASS] {name} -> HTTP 200")
            return True
    except urllib.error.URLError as exc:
        print(f"[FAIL] {name} ({url}) -> {exc.reason}")
        return False
    except Exception as exc:  # noqa: BLE001
        print(f"[FAIL] {name} ({url}) -> {exc}")
        return False


def main() -> int:
    results = [check_url(name, url) for name, url in CHECKS]
    if all(results):
        print("All AgriPulse smoke checks passed.")
        return 0
    print("One or more AgriPulse smoke checks failed.", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
