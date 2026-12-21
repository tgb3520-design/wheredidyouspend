# src/app.html 의 /*TABLE*/ 자리에 간이세액표, /*NOTI*/ 에 결제 알림 해석기, /*HOOK*/ 에 자동 기록 코드를 넣어 public/index.html 을 만든다.
from pathlib import Path
here = Path(__file__).parent
html = (here / "app.html").read_text(encoding="utf-8")
table = (here / "tax-table.js").read_text(encoding="utf-8")
noti = (here / "noti-parse.js").read_text(encoding="utf-8")
hook = (here / "hook.js").read_text(encoding="utf-8")
rate = (here / "rate.js").read_text(encoding="utf-8")
pig = (here / "pig.js").read_text(encoding="utf-8")
for k, v in (("/*TABLE*/", table), ("/*NOTI*/", noti), ("/*HOOK*/", hook), ("/*RATE*/", rate), ("/*PIG*/", pig)):
    assert html.count(k) == 1, k
    html = html.replace(k, v)
(here.parent / "public" / "index.html").write_text(html, encoding="utf-8")
