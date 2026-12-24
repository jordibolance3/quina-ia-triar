"""Recalcula resum.json per una via independent (només biblioteca estàndard).

Ús:  python scripts/validar_dades.py --origen <carpeta comparia_actualitzat/data>
Acaba amb error si alguna xifra no coincideix.
"""
import argparse
import csv
import json
import math
import statistics as st
import sys
from collections import defaultdict
from pathlib import Path

ARREL = Path(__file__).resolve().parents[1]
PUNTS = {"a_better": (1, 0), "b_better": (0, 1), "both_good": (.5, .5), "both_bad": (.5, .5)}


def llegeix(p):
    with open(p, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--origen", type=Path, required=True)
    a = ap.parse_args()
    d = json.loads((ARREL / "docs" / "data" / "resum.json").read_text(encoding="utf-8"))
    files = [r for r in llegeix(a.origen / "comparia_2026_recent_10000.csv")
             if r["selection_mode"] == "random"]
    temes = defaultdict(set)
    for r in llegeix(a.origen / "pont_categories_recent.csv"):
        temes[r["response_id"]].add(r["category_group"])

    fets = 0

    def igual(nom, obtingut, esperat, tol=0.006):
        nonlocal fets
        ok = obtingut == esperat if esperat is None or obtingut is None \
            else math.isclose(obtingut, esperat, abs_tol=tol)
        if not ok:
            raise SystemExit(f"ERROR {nom}: web={obtingut} recalculat={esperat}")
        fets += 1

    per_model, per_tema, wh = defaultdict(list), defaultdict(list), defaultdict(list)
    rap = defaultdict(lambda: [0, 0])
    for r in files:
        punts = PUNTS[r["choice_original"]]
        for i, c in enumerate("ab"):
            m = r[f"model_{c}"]
            per_model[m].append((punts[i], r["choice_original"]))
            for t in temes[r["response_id"]]:
                per_tema[m, t].append(punts[i])
            if float(r[f"output_tokens_{c}"]) > 0 and r[f"energy_estimate_kwh_{c}"]:
                wh[m].append((1e6 * float(r[f"energy_estimate_kwh_{c}"])
                              / float(r[f"output_tokens_{c}"]), punts[i]))
        la, lb = float(r["latency_seconds_a"]), float(r["latency_seconds_b"])
        if punts[0] != .5 and la > 0 and lb > 0 and la != lb:
            encert = int((la < lb) == (punts[0] == 1))
            for clau in ["global", *temes[r["response_id"]]]:
                rap[clau][0] += 1
                rap[clau][1] += encert

    igual("converses", d["meta"]["converses"], len(files))
    igual("models", len(d["models"]), len(per_model))
    for f in d["models"]:
        v = per_model[f["id"]]
        igual("n " + f["id"], f["n"], len(v))
        igual("V+E+D", f["victories"] + f["derrotes"] + f["both_good"] + f["both_bad"], len(v))
        igual("both_good", f["both_good"], sum(x[1] == "both_good" for x in v))
        igual("both_bad", f["both_bad"], sum(x[1] == "both_bad" for x in v))
        igual("index " + f["id"], f["index"],
              100 * sum(x[0] for x in v) / len(v) if len(v) >= 30 else None)
        w = wh[f["id"]]
        igual("wh " + f["id"], f["wh_1000"], st.median(x[0] for x in w) if len(w) >= 30 else None)
        igual("index_energia", f["index_energia"],
              100 * sum(x[1] for x in w) / len(w) if len(w) >= 30 else None)
    igual("participacions", sum(f["n"] for f in d["models"]), 2 * len(files))
    igual("mitjana de punts", sum(sum(x[0] for x in v) for v in per_model.values()), len(files))

    ok = {m: (st.median(x[0] for x in w), sum(x[1] for x in w) / len(w)) for m, w in wh.items() if len(w) >= 30}
    millors = {m for m, (e, i) in ok.items() if all(i2 <= i for e2, i2 in ok.values() if e2 <= 1.05 * e)}
    igual("models eficients", len(millors ^ {f["id"] for f in d["models"] if f["eficient"]}), 0)

    igual("cel·les tema", len(d["temes"]), len(per_tema))
    for f in d["temes"]:
        v = per_tema[f["id"], f["grup"]]
        igual("n tema", f["n"], len(v))
        igual("index tema", f["index"], 100 * sum(v) / len(v) if len(v) >= 30 else None)

    r = d["rapidesa"]
    for clau, f in [("global", r["global"]), *((g["grup"], g) for g in r["per_grup"])]:
        igual("n rapidesa " + clau, f["n"], rap[clau][0])
        igual("pct rapidesa " + clau, f["pct"], 100 * rap[clau][1] / rap[clau][0])
    igual("exclosos", r["global"]["n"] + sum(r["exclosos"].values()), len(files))
    igual("franges", sum(f["n"] for f in r["per_diferencia"]), r["global"]["n"])
    print(f"CORRECTE: {fets} comprovacions, cap diferència")


if __name__ == "__main__":
    main()
