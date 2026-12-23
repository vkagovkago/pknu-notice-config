# make_rooms_json·health_check의 규칙 확인(통신 없음):  python tools/test_tools.py
import os
import sys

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
print("ok")
