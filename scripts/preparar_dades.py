"""Calcula les taules resum de les quatre preguntes a partir del CSV de ComparIA.

Ús:  python scripts/preparar_dades.py --origen <carpeta comparia_actualitzat/data>
Escriu docs/data/resum.json, que és l'únic fitxer de dades que llegeix la web.

Regles (memòria PFP1, apartats 5.2 i 6.3):
- Anàlisi de referència: selection_mode = random.
- Índex de preferència = 100 * (victòries + 0,5 * empats) / participacions.
- Un grup temàtic compta una sola vegada per conversa.
- Mínim de 30 casos per mostrar un resultat; per sota, el valor queda buit.
"""
import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

ARREL = Path(__file__).resolve().parents[1]
MINIM = 30
MARGE_ENERGIA = 1.05  # dues taxes estimades que difereixen menys d'un 5% es tracten com a iguals
Z = 1.959963984540054


def wilson(k, n):
    """Interval de Wilson del 95% per a una proporció, en percentatge."""
    if n == 0:
        return None, None
    p = k / n
    centre = (p + Z**2 / (2 * n)) / (1 + Z**2 / n)
    marge = Z * np.sqrt(p * (1 - p) / n + Z**2 / (4 * n**2)) / (1 + Z**2 / n)
    return 100 * (centre - marge), 100 * (centre + marge)


def arrodoneix(x, d=2):
    return None if x is None or pd.isna(x) else round(float(x), d)


def participacions(conv):
    """Passa els costats A i B a una fila per model i conversa."""
    parts = []
    for c, altre in (("a", "b"), ("b", "a")):
        parts.append(pd.DataFrame({
            "response_id": conv["response_id"],
            "model": conv[f"model_{c}"],
            "rival": conv[f"model_{altre}"],
            "score": conv[f"score_{c}"],
            "vot": conv["choice_original"],
            "tokens": conv[f"output_tokens_{c}"],
            "energia": conv[f"energy_estimate_kwh_{c}"],
            "latencia": conv[f"latency_seconds_{c}"],
        }))
    return pd.concat(parts, ignore_index=True)


def resum_index(g):
    """Recomptes i índex d'un conjunt de participacions d'un mateix model."""
    n = len(g)
    fila = {
        "n": n,
        "victories": int((g["score"] == 1).sum()),
        "derrotes": int((g["score"] == 0).sum()),
        "both_good": int((g["vot"] == "both_good").sum()),
        "both_bad": int((g["vot"] == "both_bad").sum()),
        "index": None, "ic_inf": None, "ic_sup": None,
    }
    if n >= MINIM:
        mitjana = g["score"].mean()
        marge = Z * g["score"].std(ddof=1) / np.sqrt(n)
        fila["index"] = arrodoneix(100 * mitjana)
        fila["ic_inf"] = arrodoneix(100 * max(0, mitjana - marge))
        fila["ic_sup"] = arrodoneix(100 * min(1, mitjana + marge))
    return fila


def pregunta_1_i_4(part, models):
    sortida = []
    index_brut = part.groupby("model")["score"].mean() * 100
    for model, g in part.groupby("model"):
        fila = {"id": model, **models[model], **resum_index(g)}
        fila["index_rivals"] = arrodoneix(g["rival"].map(index_brut).mean())
        fila["latencia_mediana"] = arrodoneix(g.loc[g["latencia"] > 0, "latencia"].median(), 3)
        # Pregunta 4: el mateix subconjunt vàlid per a l'energia i per a l'índex.
        v = g[(g["tokens"] > 0) & g["energia"].notna()]
        ratio = 1000 * 1000 * v["energia"] / v["tokens"]  # Wh per 1.000 tokens
        prou = len(v) >= MINIM
        fila["n_energia"] = len(v)
        fila["wh_1000"] = arrodoneix(ratio.median(), 4) if prou else None
        fila["wh_1000_q1"] = arrodoneix(ratio.quantile(.25), 4) if prou else None
        fila["wh_1000_q3"] = arrodoneix(ratio.quantile(.75), 4) if prou else None
        fila["wh_resposta"] = arrodoneix((1000 * v["energia"]).median(), 4) if prou else None
        fila["index_energia"] = arrodoneix(100 * v["score"].mean()) if prou else None
        sortida.append(fila)
    # Eficients: cap altre model té un índex més alt amb la mateixa energia (±5%) o menys.
    amb = [f for f in sortida if f["wh_1000"] is not None]
    for f in sortida:
        f["eficient"] = f in amb and not any(
            g["wh_1000"] <= MARGE_ENERGIA * f["wh_1000"] and g["index_energia"] > f["index_energia"]
            for g in amb)
    return sorted(sortida, key=lambda f: -(f["index"] if f["index"] is not None else -1))


def pregunta_2(part, pont):
    creuat = part.merge(pont, on="response_id", validate="many_to_many")
    return [{"id": m, "grup": t, **resum_index(g)}
            for (m, t), g in creuat.groupby(["model", "grup"])]


def recompte_rapid(d):
    n, k = len(d), int(d["guanya_rapid"].sum())
    if n < MINIM:
        return {"n": n, "k": k, "pct": None, "ic_inf": None, "ic_sup": None}
    inf, sup = wilson(k, n)
    return {"n": n, "k": k, "pct": arrodoneix(100 * k / n),
            "ic_inf": arrodoneix(inf), "ic_sup": arrodoneix(sup)}


def pregunta_3(conv, pont):
    la, lb = conv["latency_seconds_a"], conv["latency_seconds_b"]
    decisiu = conv["score_a"] != 0.5
    positiva = (la > 0) & (lb > 0)
    v = conv[decisiu & positiva & (la != lb)].copy()
    v["rapid_a"] = v["latency_seconds_a"] < v["latency_seconds_b"]
    v["guanya_rapid"] = v["rapid_a"] == (v["score_a"] == 1)
    v["dif"] = (v["latency_seconds_a"] - v["latency_seconds_b"]).abs()
    talls = [0, 0.25, 0.5, 1, 2, 5, np.inf]
    noms = ["< 0,25 s", "0,25–0,5 s", "0,5–1 s", "1–2 s", "2–5 s", "> 5 s"]
    v["franja"] = pd.cut(v["dif"], talls, labels=noms, right=False)
    creuat = v.merge(pont, on="response_id")
    return {
        "exclosos": {
            "empats": int((~decisiu).sum()),
            "latencia_zero": int((decisiu & ~positiva).sum()),
            "latencia_igual": int((decisiu & positiva & (la == lb)).sum()),
        },
        "global": recompte_rapid(v),
        "per_grup": [{"grup": t, **recompte_rapid(g)} for t, g in creuat.groupby("grup")],
        "per_diferencia": [{"franja": f, **recompte_rapid(g)}
                           for f, g in v.groupby("franja", observed=False)],
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--origen", type=Path, required=True)
    ap.add_argument("--sortida", type=Path, default=ARREL / "docs" / "data" / "resum.json")
    a = ap.parse_args()

    conv = pd.read_csv(a.origen / "comparia_2026_recent_10000.csv", encoding="utf-8-sig")
    pont = (pd.read_csv(a.origen / "pont_categories_recent.csv", encoding="utf-8-sig")
            [["response_id", "category_group"]].drop_duplicates()
            .rename(columns={"category_group": "grup"}))
    meta = pd.read_csv(a.origen / "models_organitzacions_pais.csv", encoding="utf-8-sig")
    noms = pd.read_csv(ARREL / "scripts" / "noms_models.csv").set_index("model_id")["nom"]
    models = {r.model_id: {"nom": noms.get(r.model_id, r.display_name), "organitzacio": r.organization,
                           "pais": r.country,
                           "origen_exacte": r.metadata_match == "exact_id_catalogue_comparia"}
              for r in meta.itertuples()}

    ref = conv[conv["selection_mode"] == "random"].reset_index(drop=True)
    part = participacions(ref)
    resultat = {
        "meta": {
            "font": "ComparIA, Ministère de la Culture (França)",
            "url": "https://huggingface.co/datasets/ministere-culture/comparia-fr-arena",
            "llicencia_dades": "Etalab 2.0 i CC BY 4.0",
            "inici": conv["conversation_date"].min(), "fi": conv["conversation_date"].max(),
            "converses_totals": len(conv), "converses": len(ref),
            "models": int(part["model"].nunique()), "minim": MINIM,
            "vots": {k: int(v) for k, v in ref["choice_original"].value_counts().items()},
        },
        "models": pregunta_1_i_4(part, models),
        "temes": pregunta_2(part, pont),
        "rapidesa": pregunta_3(ref, pont),
        # Comprovació de sensibilitat: totes les modalitats de selecció.
        "sensibilitat": {
            "models": [{"id": m, **resum_index(g)}
                       for m, g in participacions(conv).groupby("model")],
            "rapidesa_global": pregunta_3(conv, pont)["global"],
        },
    }
    a.sortida.parent.mkdir(parents=True, exist_ok=True)
    a.sortida.write_text(json.dumps(resultat, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{a.sortida}  ({a.sortida.stat().st_size / 1024:.0f} KB)")


if __name__ == "__main__":
    main()
