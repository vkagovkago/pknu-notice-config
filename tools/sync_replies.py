# 답장 전용 저장소(pknu-notice-replies)의 replies.json을 검사해 이 저장소 replies.json으로 옮긴다.
# 관리자 토큰은 답장 저장소만 쓸 수 있다. 그 토큰이 새도 여기로는 형식에 맞는 답장만 들어온다.
import json, re, sys, urllib.request

SRC = "https://raw.githubusercontent.com/vkagovkago/pknu-notice-replies/main/replies.json"
ID = re.compile(r"^[A-Z0-9]{4}-[A-Z0-9]{4}$")
DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def clean(src):
    replies = src.get("replies")
    if not isinstance(replies, dict):
        raise ValueError("replies가 객체가 아님")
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
        src = json.loads(r.read().decode("utf-8"))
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
        print("ok")
    else:
        main()
