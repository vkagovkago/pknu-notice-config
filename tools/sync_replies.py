# 답장 전용 저장소(pknu-notice-replies)의 replies.json을 검사해 이 저장소 replies.json으로 옮긴다.
# 관리자 토큰은 답장 저장소만 쓸 수 있다. 그 토큰이 새도 여기로는 형식에 맞는 답장만 들어온다.
import json, re, sys, urllib.request

SRC = "https://raw.githubusercontent.com/vkagovkago/pknu-notice-replies/main/replies.json"
ID = re.compile(r"^[A-Z0-9]{4}-[A-Z0-9]{4}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
# 토큰이 새서 답장을 잔뜩 밀어 넣어도 사용자 폰이 큰 파일을 받지 않게. 넘으면 옮기지 않고 실패한다(config 쪽은 그대로).
MAX_BYTES = 1_000_000
MAX_REPLIES = 1000


def clean(src):
    replies = src.get("replies")
    if not isinstance(replies, dict):
        raise ValueError("replies가 객체가 아님")
    if len(replies) > MAX_REPLIES:
        raise ValueError(f"답장 {len(replies)}개, 상한 {MAX_REPLIES}개 초과")
    out = {}
    for k, v in replies.items():
        if not ID.match(k) or not isinstance(v, dict):
            continue
        text = v.get("text")
        if not isinstance(text, str) or not text.strip():
            continue
        date = v.get("date") if isinstance(v.get("date"), str) and DATE.match(v.get("date")) else ""
        out[k] = {"text": text.strip()[:2000], "date": date}
    return out


def main(dst="replies.json"):
    with urllib.request.urlopen(SRC, timeout=30) as r:
        raw = r.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError(f"replies.json이 {MAX_BYTES}바이트를 넘음")
    src = json.loads(raw.decode("utf-8"))
    old = json.load(open(dst, encoding="utf-8"))
    new = {"_how": old.get("_how", ""), "replies": clean(src)}
    with open(dst, "w", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(new, ensure_ascii=False, indent=2) + "\n")
    print(f"답장 {len(new['replies'])}개")


if __name__ == "__main__":
    if sys.argv[1:] == ["test"]:
        got = clean({"replies": {
            "AB12-CD34": {"text": " 고마워요 ", "date": "2026-12-18"},
            "bad": {"text": "x"},
            "EF56-GH78": {"text": ""},
            "JK23-MN45": {"text": "y" * 3000, "date": "<script>"},
            "PQ67-RS89": "문자열",
        }})
        assert got == {"AB12-CD34": {"text": "고마워요", "date": "2026-12-18"},
                       "JK23-MN45": {"text": "y" * 2000, "date": ""}}, got
        try:
            clean({"replies": {f"AB{i:02d}-CD34": {"text": "x"} for i in range(MAX_REPLIES + 1)}})
            raise AssertionError("상한 초과인데 통과함")
        except ValueError:
            pass
        print("ok")
    else:
        main()
