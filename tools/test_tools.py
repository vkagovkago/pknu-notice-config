# make_rooms_json·health_check의 규칙 확인(통신 없음):  python tools/test_tools.py
import json
import os
import sys
import tempfile
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import health_check as health
import make_rooms_json as rooms

# "매일"은 월~금, 50분/75분은 하루치 교시로 가린다. 진짜 일요일 수업은 그대로.
daily = rooms.slots(rooms.parse_blocks("매일2,3,4"), "3-3-0")
assert daily == [(d, 600, 770) for d in ("MON", "TUE", "WED", "THU", "FRI")], daily
assert rooms.slots(rooms.parse_blocks("일1"), "1-1-0") == [("SUN", 540, 590)]
assert rooms.slots(rooms.parse_blocks("화4 목4"), "3-3-0") == [("TUE", 810, 885), ("THU", 810, 885)]

# 새 학기 계획서가 모이기 전에는 직전 정규학기로 본다
plan = lambda n, kor: [{"kor": kor, "cyber": False}] * n
prev = lambda y, t, g: calls.append((y, t)) or plan(150, "Y")
calls = []
assert health.pick_report_term((2027, "U0003001", plan(711, "N")), prev)[:2] == (2026, "U0003002")
assert health.pick_report_term((2026, "U0003002", plan(3, "Y")), prev)[:2] == (2026, "U0003001")
assert len(calls) == 2
assert health.pick_report_term((2027, "U0003001", plan(200, "Y")), prev)[:2] == (2027, "U0003001")
assert len(calls) == 2

# 강의계획서 등록 현황 집계: 전체·국문(KOR_YN=Y)·사이버 제외 정규 국문, term은 courses/<학기> 꼴
sample = [{"kor": "Y", "cyber": False}, {"kor": "Y", "cyber": False}, {"kor": "Y", "cyber": True}, {"kor": "N", "cyber": False}]
stats = health.syllabus_stats(2027, "U0003001", sample)
assert stats == {"term": "2027-1", "total": 4, "kor_y": 3, "kor_y_regular": 2}, stats
assert health.syllabus_stats(2027, "U0003002", [])["term"] == "2027-2"
assert health.syllabus_stats(2027, "U0003003", [])["term"] == "2027-S"
assert health.syllabus_stats(2027, "U0003004", [])["term"] == "2027-W"

# 등록 로그: 변동이 있을 때만 한 줄 추가, 부모 폴더 생성, 마지막 유효 JSON 줄과 비교
kst = timezone(timedelta(hours=9))
t1 = datetime(2026, 12, 29, 22, 45, tzinfo=kst)
t2 = t1 + timedelta(days=1)
with tempfile.TemporaryDirectory() as d:
    path = os.path.join(d, "sub", "dir", "syllabus_log.jsonl")
    assert health.append_syllabus_log(path, stats, t1) is True
    lines = open(path, encoding="utf-8").read().splitlines()
    assert len(lines) == 1, lines
    assert json.loads(lines[0]) == {
        "checked_at": "2026-12-29T22:45:00+09:00", "term": "2027-1", "total": 4, "kor_y": 3, "kor_y_regular": 2}, lines
    # 같은 값이면 추가하지 않는다
    assert health.append_syllabus_log(path, dict(stats), t2) is False
    assert len(open(path, encoding="utf-8").read().splitlines()) == 1
    # term·total·kor_y·kor_y_regular 중 하나라도 바뀌면 추가한다
    for key, value in (("term", "2027-S"), ("total", 5), ("kor_y", 4), ("kor_y_regular", 3)):
        assert health.append_syllabus_log(path, dict(stats, **{key: value}), t2) is True, key
    lines = open(path, encoding="utf-8").read().splitlines()
    assert len(lines) == 5, len(lines)
    assert json.loads(lines[-1])["kor_y_regular"] == 3
    # 마지막 줄이 깨진 JSON이어도 마지막 '유효한' 줄과 비교한다
    with open(path, "a", encoding="utf-8") as f:
        f.write("{broken\n")
    assert health.append_syllabus_log(path, dict(stats, kor_y_regular=3), t2) is False
    assert health.append_syllabus_log(path, stats, t2) is True

# check_irumi 결과 문구에 국문 계획서 개수가 보인다(통신 없이 가짜 목록으로)
orig_terms, orig_list = health.rooms.terms_by_date, health.rooms.list_courses
try:
    health.rooms.terms_by_date = lambda today: [(2026, "U0003004"), (2027, "U0003001")]
    health.rooms.list_courses = lambda y, t, g: [{"kor": "N", "cyber": False}] * 717
    msg, ctx = health.check_irumi()
    assert msg == "2027 U0003001 과목 717개 (국문 계획서 0개)", msg
    assert ctx[:2] == (2027, "U0003001") and len(ctx[2]) == 717
    health.rooms.list_courses = lambda y, t, g: [{"kor": "Y", "cyber": False}] * 120 + [{"kor": "N", "cyber": False}] * 597
    msg, _ = health.check_irumi()
    assert msg == "2027 U0003001 과목 717개 (국문 계획서 120개)", msg
finally:
    health.rooms.terms_by_date, health.rooms.list_courses = orig_terms, orig_list
print("ok")
