# Quina IA triar?

Visualització de preferències, rapidesa i energia estimada de 44 models d'IA,
a partir de 6.947 comparacions de [ComparIA](https://huggingface.co/datasets/ministere-culture/comparia-fr-arena)
(5 d'octubre – 2 de novembre de 2026). Projecte final de Visualització de Dades, UOC.

## Executar-la en local

La pàgina ja porta les dades i la biblioteca D3; només cal un servidor web:

```
python -m http.server 8000 --directory docs
```

i obrir <http://localhost:8000>.

## Contingut

- `docs/` – la web: `index.html`, estils, codi, D3 i dades resumides.
- `scripts/preparar_dades.py` – calcula `docs/data/resum.json`.
- `scripts/validar_dades.py` – recalcula les xifres per una via independent.
- `scripts/comprovar_robustesa.py` – comprova si els patrons es poden deure a l'atzar o al model.

Els scripts necessiten pandas i numpy, i els CSV preparats a la primera part del projecte,
que no s'inclouen aquí.

## Llicències

- Codi: MIT (vegeu `LICENSE`). D3 v7.9.2: ISC (`docs/lib/d3.LICENSE.txt`).
- Dades: ComparIA, Ministère de la Culture (França), Etalab 2.0 i CC BY 4.0.
  Canvis introduïts: selecció de les converses més recents, filtre de comparacions
  aleatòries, noms de model llegibles, agrupació temàtica pròpia i càlcul d'indicadors.
