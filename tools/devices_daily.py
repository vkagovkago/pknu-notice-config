"""날짜(한국 시간)별 기기 총수 기록: python tools/devices_daily.py site/data/devices_daily.json

앱은 기기가 처음 열린 날을 따로 남기지 않는다(Firestore stats/devices는 버전별 누계뿐).
그래서 Pages 워크플로가 30분마다 지금 총수를 그날 칸에 덮어 쓴다. 하루의 마지막 값이 그날 끝 총수,
오늘 새 기기 = 지금 총수 - 어제까지 마지막 총수. 파일은 지난 배포본에서 이어 받는다(없으면 SEED).
"""
import json
import sys
import urllib.request
from datetime import datetime, timedelta, timezone

URL = "https://firestore.googleapis.com/v1/projects/pknu-notice/databases/(default)/documents/stats/devices"
SEED = {"2026-12-16": 24}  # 테스트 기기 2대를 뺀 뒤 12-16 끝 총수(세션 기록)


def main(path):
    try:
        days = json.load(open(path, encoding="utf-8"))
        if not isinstance(days, dict) or not days:
            raise ValueError
    except Exception:
        days = dict(SEED)
    doc = json.load(urllib.request.urlopen(URL, timeout=20))
    total = sum(int(v.get("integerValue", 0)) for v in doc.get("fields", {}).values())
    today = datetime.now(timezone(timedelta(hours=9))).strftime("%Y-%m-%d")
    days[today] = total
    json.dump(dict(sorted(days.items())), open(path, "w", encoding="utf-8"), separators=(",", ":"))
    print("devices", today, total)


if __name__ == "__main__":
    main(sys.argv[1])
