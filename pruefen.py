import json, re, sys
d = sys.argv[1]
assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", d), "Datum"
p = json.load(open(f"content/{d}.json", encoding="utf-8"))
idx = json.load(open("content/index.json", encoding="utf-8"))["days"]
def text(v): return isinstance(v, str) and v.strip() != ""
def texte(v): return isinstance(v, list) and v and all(map(text, v))
assert d in idx and len(idx) == len(set(idx)), "index.json"
assert len(p["news"]) == 5, "5 Meldungen"
for n in p["news"]:
    assert all(text(n[k]) for k in ("title", "text", "source", "url")) and n["url"].startswith("https://"), "Meldung"
assert len(p["cards"]) == 4, "4 Karten"
for c in p["cards"]:
    assert all(text(c[k]) for k in ("topic", "title", "merk", "beispiel", "fehler")) and texte(c["text"]), "Karte"
    assert c["tun"] is None or text(c["tun"]), "tun"
assert {"Kamera", "Finanzen & Börse", "Unternehmertum & Führung"} <= {c["topic"] for c in p["cards"]}, "Schwerpunkte"
r = p["recipe"]
assert all(text(r[k]) for k in ("title", "time", "servings", "tip")) and texte(r["ingredients"]) and texte(r["steps"]), "Rezept"
assert len(p["quiz"]) == 5, "5 Fragen"
for q in p["quiz"]:
    assert text(q["q"]) and text(q["why"]) and texte(q["a"]) and len(q["a"]) == 3 and q["c"] in (0, 1, 2), "Quiz"
print("OK")
