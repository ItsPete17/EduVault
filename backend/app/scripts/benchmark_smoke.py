"""Read-only, loopback-only timing smoke; not a load test or performance SLA."""
import argparse
import json
from math import ceil
from statistics import median
from time import perf_counter
from urllib.parse import urlsplit

import httpx


def validate_base_url(value: str) -> str:
    parsed = urlsplit(value)
    if (parsed.scheme not in {"http", "https"}
            or parsed.hostname not in {"127.0.0.1", "localhost", "::1"}
            or parsed.username or parsed.password or parsed.query or parsed.fragment):
        raise ValueError("Use a loopback HTTP(S) API URL without credentials, query, or fragment")
    return value.rstrip("/")


def measure(client: httpx.Client, base_url: str, samples: int) -> list[dict]:
    base_url = validate_base_url(base_url)
    if not 1 <= samples <= 30:
        raise ValueError("samples must be between 1 and 30")
    results = []
    for name, path in (
        ("health", "/health"), ("readiness", "/ready"),
        ("search", "/resources?search=database&size=2"),
        ("pagination", "/resources?page=1&size=2&sort=newest"),
    ):
        durations, statuses = [], []
        for _ in range(samples):
            start = perf_counter()
            try:
                response = client.get(base_url + path)
                statuses.append(response.status_code)
            except httpx.HTTPError:
                statuses.append(0)
            durations.append((perf_counter() - start) * 1000)
        ordered = sorted(durations)
        results.append({"operation": name, "samples": samples, "statuses": statuses,
                        "min_ms": round(min(durations), 3), "median_ms": round(median(durations), 3),
                        "p95_ms": round(ordered[ceil(samples * .95) - 1], 3), "max_ms": round(max(durations), 3)})
    return results


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://127.0.0.1:8000/api/v1")
    parser.add_argument("--samples", type=int, default=5)
    args = parser.parse_args()
    try:
        with httpx.Client(timeout=5, follow_redirects=False, trust_env=False) as client:
            results = measure(client, args.base_url, args.samples)
    except ValueError as exc:
        parser.error(str(exc))
    print(json.dumps({"kind": "development_smoke", "results": results}, indent=2))
    if any(code != 200 for row in results for code in row["statuses"]):
        raise SystemExit(1)


if __name__ == "__main__":
    main()
