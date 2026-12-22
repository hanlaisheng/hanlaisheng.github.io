#!/usr/bin/env python3
"""把 hanlaisheng/yuanshao 的最新正式版同步到官网 release.json。

由 .github/workflows/sync-release.yml 定时运行（也可手动 workflow_dispatch）。
使用 GitHub Actions 自带的 GITHUB_TOKEN 访问 Releases API，不受匿名 IP 限流影响。
"""
import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

REPO = "hanlaisheng/yuanshao"
OUT = Path(__file__).resolve().parent.parent / "release.json"


def fetch_latest():
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "yuanshao-homepage-sync",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token:
        headers["Authorization"] = "Bearer " + token
    url = f"https://api.github.com/repos/{REPO}/releases/latest?ts={os.urandom(4).hex()}"
    req = urllib.request.Request(url, headers=headers)
    with urllib.request.urlopen(req, timeout=30) as resp:
        return json.loads(resp.read().decode("utf-8"))


def normalize(rel):
    assets = []
    for a in rel.get("assets") or []:
        name = a.get("name") or ""
        if not name.lower().endswith(".apk"):
            continue
        digest = a.get("digest") or ""
        assets.append({
            "name": name,
            "size": a.get("size"),
            "browser_download_url": a.get("browser_download_url"),
            "digest": digest,
            "sha256": digest.replace("sha256:", "") if digest.startswith("sha256:") else "",
            "updated_at": a.get("updated_at"),
        })
    # arm64 包优先
    assets.sort(key=lambda x: (0 if "arm64" in x["name"].lower() else 1, x["name"]))
    tag = rel.get("tag_name") or ""
    return {
        "tag_name": tag,
        "version": tag.lstrip("vV"),
        "name": rel.get("name") or "",
        "html_url": rel.get("html_url") or "",
        "published_at": rel.get("published_at") or rel.get("created_at") or "",
        "assets": assets,
        "synced_at": __import__("datetime").datetime.utcnow().replace(microsecond=0).isoformat() + "Z",
    }


def main():
    try:
        rel = fetch_latest()
        if not str(rel.get("tag_name") or "").startswith("v"):
            raise ValueError("unexpected tag_name: %r" % (rel.get("tag_name"),))
        data = normalize(rel)
        if not data["assets"]:
            raise ValueError("latest release has no APK asset")
        OUT.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print("synced %s -> %s (%s)" % (data["tag_name"], OUT.name, data["assets"][0]["name"]))
    except Exception as exc:  # noqa: BLE001
        print("sync failed:", exc, file=sys.stderr)
        sys.exit(1)


if __name__ == "__main__":
    main()