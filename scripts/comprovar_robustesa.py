"""Comprova si els patrons de les quatre preguntes resisteixen explicacions alternatives.

Ús:  python scripts/comprovar_robustesa.py --origen <carpeta comparia_actualitzat/data>
Imprimeix el detall i desa a docs/data/robustesa.json les xifres que cita la web.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from preparar_dades import MINIM, participacions, wilson


def spearman(x, y):
    """Correlació de rangs, sense dependre de scipy."""
    return x.rank().corr(y.rank())


def bradley_terry(ref, models, extra=None, passos=60):
    """Força de cada model (empat = mitja victòria) i, opcionalment, efectes comuns."""
    pos = {m: i for i, m in enumerate(models)}
    n = len(ref)
    X = np.zeros((n, len(models)))
    X[np.arange(n), ref["model_a"].map(pos)] += 1
    X[np.arange(n), ref["model_b"].map(pos)] -= 1
    if extra is not None:
        X = np.column_stack([X, extra])
    y = ref["score_a"].to_numpy(float)
    regul = np.full(X.shape[1], 1e-3)
    if extra is not None:
        regul[len(models):] = 0
    b = np.zeros(X.shape[1])
    for _ in range(passos):
        p = 1 / (1 + np.exp(-X @ b))
        H = (X * (p * (1 - p))[:, None]).T @ X + np.diag(regul)
        pas = np.linalg.solve(H, X.T @ (y - p) - regul * b)
        b += pas
        if np.abs(pas).max() < 1e-10:
            break
    return b, np.sqrt(np.diag(np.linalg.inv(H)))


def main():
    sys.stdout.reconfigure(encoding="utf-8")
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--origen", type=Path, required=True)
    a = ap.parse_args()
    conv = pd.read_csv(a.origen / "comparia_2026_recent_10000.csv", encoding="utf-8-sig")
    pont = (pd.read_csv(a.origen / "pont_categories_recent.csv", encoding="utf-8-sig")
            [["response_id", "category_group"]].drop_duplicates())
    ref = conv[conv["selection_mode"] == "random"].reset_index(drop=True)
    part = participacions(ref)
    models = sorted(part["model"].unique())
    index = part.groupby("model")["score"].mean() * 100
    n = part.groupby("model").size()
    valids = n[n >= MINIM].index

    print("P1 · Els rivals expliquen l'ordre?")
    forca = pd.Series(bradley_terry(ref, models)[0], index=models)
    print(f"  Spearman índex vs. Bradley-Terry: {spearman(index[valids], forca[valids]):.3f}")
    tots = participacions(conv).groupby("model")["score"].mean() * 100
    print(f"  Spearman random vs. totes les modalitats: {spearman(index[valids], tots[valids]):.3f}")
    dec = ref[ref["score_a"] != .5]
    k = int((dec["score_a"] == 1).sum())
    inf, sup = wilson(k, len(dec))
    print(f"  El costat A guanya {100 * k / len(dec):.1f}% dels vots decisius (IC {inf:.1f}-{sup:.1f})")

    cita = {"costat_a_pct": round(100 * k / len(dec), 1)}

    print("P2 · Les diferències entre temes superen l'atzar?")
    grups = [g for g in sorted(pont["category_group"].unique()) if g != "Altres"]
    M = (pd.crosstab(pont["response_id"], pont["category_group"]).reindex(ref["response_id"])[grups] > 0)
    M = np.vstack([M.to_numpy(float)] * 2)  # mateix ordre que participacions(): A i després B
    s, codi = part["score"].to_numpy(float), part["model"].to_numpy()
    rng = np.random.default_rng(20261224)

    def dispersio(si, Mi):
        ni = Mi.sum(0)
        ok = ni >= MINIM
        x = 100 * (si @ Mi)[ok] / ni[ok]
        return (ni[ok] * (x - 100 * si.mean()) ** 2).sum(), (np.ptp(x) if ok.sum() > 1 else np.nan)

    p_valors, rangs, atzar, total_obs, total_sim = [], [], [], 0, np.zeros(2000)
    for m in valids:
        idx = np.flatnonzero(codi == m)
        si, Mi = s[idx], M[idx]
        obs, rang = dispersio(si, Mi)
        sims = np.array([dispersio(rng.permutation(si), Mi) for _ in range(2000)])
        p_valors.append((1 + (sims[:, 0] >= obs).sum()) / 2001)
        rangs.append(rang)
        atzar.append(np.nanmedian(sims[:, 1]) if np.isfinite(rang) else np.nan)
        total_obs += obs
        total_sim += sims[:, 0]
    p = pd.Series(p_valors, index=valids).sort_values()
    print(f"  Rang medià entre temes: {np.nanmedian(rangs):.1f} punts; esperat per atzar: {np.nanmedian(atzar):.1f}")
    print(f"  Prova conjunta per permutació: p = {(1 + (total_sim >= total_obs).sum()) / 2001:.4f}")
    cita["temes"] = {"rang_observat": round(float(np.nanmedian(rangs)), 1),
                     "rang_atzar": round(float(np.nanmedian(atzar)), 1),
                     "p": round((1 + int((total_sim >= total_obs).sum())) / 2001, 2)}
    bh = p.to_numpy() * len(p) / np.arange(1, len(p) + 1)
    print(f"  Models amb p < 0,05: {(p < .05).sum()} de {len(p)}; després de Benjamini-Hochberg: "
          f"{(np.minimum.accumulate(bh[::-1])[::-1] < .05).sum()}")
    print("  " + ", ".join(f"{m} ({v:.3f})" for m, v in p.head(6).items()))

    print("P3 · És la rapidesa o és el model?")
    v = ref[(ref["score_a"] != .5) & (ref["latency_seconds_a"] > 0) & (ref["latency_seconds_b"] > 0)
            & (ref["latency_seconds_a"] != ref["latency_seconds_b"])].reset_index(drop=True)
    rapid = np.where(v["latency_seconds_a"] < v["latency_seconds_b"], .5, -.5)
    for nom, extra in [("rapidesa", rapid[:, None]),
                       ("rapidesa + costat A + longitud", np.column_stack([
                           rapid, np.full(len(v), 1.0),
                           np.log(v["output_tokens_a"].clip(lower=1) / v["output_tokens_b"].clip(lower=1))]))]:
        b, se = bradley_terry(v, models, extra)
        j = len(models)
        inf, mig, sup = (100 / (1 + np.exp(-(b[j] + z * se[j]) / 2)) for z in (-1.96, 0, 1.96))
        cita.setdefault("rapid_igual_model", {"pct": round(mig, 1), "ic_inf": round(inf, 1), "ic_sup": round(sup, 1)})
        print(f"  A igual model ({nom}): guanya el ràpid {mig:.1f}% (IC {inf:.1f}-{sup:.1f})")
    print(f"  Efecte longitud (log): {b[-1]:.3f} ± {1.96 * se[-1]:.3f}")
    llarg = v["output_tokens_a"] != v["output_tokens_b"]
    guanya_llarg = ((v["output_tokens_a"] > v["output_tokens_b"]) == (v["score_a"] == 1))[llarg]
    inf, sup = wilson(int(guanya_llarg.sum()), len(guanya_llarg))
    print(f"  Guanya la resposta més llarga: {100 * guanya_llarg.mean():.1f}% (IC {inf:.1f}-{sup:.1f})")

    print("P4 · Energia estimada i preferència")
    w = part[(part["tokens"] > 0) & part["energia"].notna()].assign(
        wh=lambda x: 1e6 * x["energia"] / x["tokens"])
    med = w.groupby("model")["wh"].median()
    dins = (w.groupby("model")["wh"].max() / w.groupby("model")["wh"].min() - 1).max()
    x, y = med[valids], index[valids]
    r = spearman(x, y)
    perm = [spearman(x, pd.Series(rng.permutation(y), index=y.index)) for _ in range(2000)]
    print(f"  Variació màxima dins d'un mateix model: {100 * dins:.4f}%")
    print(f"  Valors diferents: {x.round(4).nunique()} per a {len(x)} models; "
          f"rang {x.min():.3f}-{x.max():.1f} Wh/1.000 tokens (x{x.max() / x.min():.0f})")
    print(f"  Spearman energia-índex: {r:.2f}; p = {(1 + sum(abs(q) >= abs(r) for q in perm)) / 2001:.3f}")
    cita["energia"] = {"spearman": round(float(r), 2), "rao_max_min": round(float(x.max() / x.min()))}
    s2 = part.groupby("model")["score"].var(ddof=1) / n
    for clau, a_, b_ in [("salt", "claude-opus-5.5", "mistral-medium-3-5"),
                         ("contrast", "kimi-k3", "gemma-4-26b-a4b-it")]:
        dif, marge = y[a_] - y[b_], 196 * np.sqrt(s2[a_] + s2[b_])
        cita[clau] = {"dif": round(float(dif), 1), "ic_inf": round(float(dif - marge), 1),
                      "ic_sup": round(float(dif + marge), 1)}
        print(f"  {a_} - {b_}: {dif:.1f} punts (IC {dif - marge:.1f} a {dif + marge:.1f}); energia x{x[a_] / x[b_]:.0f}")
    desti = Path(__file__).resolve().parents[1] / "docs" / "data" / "robustesa.json"
    desti.write_text(json.dumps(cita, ensure_ascii=False, indent=1), encoding="utf-8")


if __name__ == "__main__":
    main()
