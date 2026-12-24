#!/usr/bin/env python3
"""Generate update.json for the 大肥鱼 in-app updater.

Usage:
  python scripts/make_update_json.py \
    --apk build/dafeiyu-1.1.0.apk \
    --version-code 2 --version-name 1.1.0 \
    --apk-url https://github.com/<owner>/<repo>/releases/download/v1.1.0/dafeiyu-1.1.0.apk \
    --changelog "新增：..." --changelog "修复：..." \
    --out github/update.json

The field `sha256` is the SHA-256 of the APK file; the app refuses to install
if the downloaded file does not match. `apkUrl` must be HTTPS.
"""
import argparse
import hashlib
import json
import os
from datetime import datetime, timezone, timedelta


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--apk', required=True)
    ap.add_argument('--version-code', type=int, required=True)
    ap.add_argument('--version-name', required=True)
    ap.add_argument('--apk-url', required=True)
    ap.add_argument('--changelog', action='append', default=[])
    ap.add_argument('--published-at', default='')
    ap.add_argument('--out', default='update.json')
    args = ap.parse_args()

    if not args.apk_url.startswith('https://'):
        raise SystemExit('apkUrl must start with https://')
    with open(args.apk, 'rb') as f:
        data = f.read()
    sha = hashlib.sha256(data).hexdigest()
    published = args.published_at or datetime.now(timezone(timedelta(hours=8))).strftime('%Y-%m-%d')
    manifest = {
        'versionCode': args.version_code,
        'versionName': args.version_name,
        'apkUrl': args.apk_url,
        'sha256': sha,
        'size': len(data),
        'changelog': args.changelog,
        'publishedAt': published,
    }
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    with open(args.out, 'w', encoding='utf-8') as f:
        json.dump(manifest, f, ensure_ascii=False, indent=2)
        f.write('\n')
    print('wrote', args.out)
    print('sha256', sha)
    print('size', len(data))


if __name__ == '__main__':
    main()
