/* Esbós del dia 1: els quatre gràfics amb dades reals.
   La interacció (detalls, filtres i comparador) s'afegeix el dia 2. */
"use strict";

const num = (x, d = 0) => new Intl.NumberFormat("ca-ES", {
  minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always",
}).format(x);
const signe = x => (x > 0 ? "+" : x < 0 ? "−" : "") + num(Math.abs(x));

/** Crea un SVG que ocupa l'amplada real del contenidor, sense escalar el text. */
function llenc(id, alt, marge, descripcio) {
  const cont = d3.select(id);
  cont.selectAll("*").remove();
  const ample = cont.node().clientWidth;
  const svg = cont.append("svg")
    .attr("viewBox", [0, 0, ample, alt]).attr("height", alt)
    .attr("role", "img").attr("aria-label", descripcio);
  return { svg, ample, alt, esq: marge.esq, dreta: ample - marge.dreta, dalt: marge.dalt, baix: alt - marge.baix };
}

function eixX(l, x, valors, format, titol) {
  const g = l.svg.append("g");
  g.selectAll("line").data(valors).join("line")
    .attr("x1", x).attr("x2", x).attr("y1", l.dalt).attr("y2", l.baix).attr("stroke", "var(--graella)");
  g.selectAll("text").data(valors).join("text")
    .attr("x", x).attr("y", l.baix + 18).attr("text-anchor", "middle").text(format);
  if (titol) g.append("text").attr("x", (l.esq + l.dreta) / 2).attr("y", l.baix + 38).attr("text-anchor", "middle").text(titol);
}

function referencia(l, x, text) {
  l.svg.append("line").attr("x1", x).attr("x2", x).attr("y1", l.dalt).attr("y2", l.baix)
    .attr("stroke", "var(--tinta-2)").attr("stroke-width", 1.5).attr("stroke-dasharray", "6 4");
  l.svg.append("text").attr("x", x).attr("y", l.dalt - 8).attr("text-anchor", "middle").text(text);
}

/** Punt amb interval del 95%: la forma comuna de les preguntes 1, 2 i 3. */
function puntInterval(sel, x, y, d, color, r = 5) {
  sel.append("line").attr("x1", x(d.ic_inf)).attr("x2", x(d.ic_sup)).attr("y1", y).attr("y2", y)
    .attr("stroke", color).attr("stroke-width", 2).attr("stroke-linecap", "round").attr("opacity", .55);
  sel.append("circle").attr("cx", x(d.valor)).attr("cy", y).attr("r", r)
    .attr("fill", color).attr("stroke", "var(--superficie)").attr("stroke-width", 2);
}

function dibuixaEmpats({ meta }) {
  const v = meta.vots, total = meta.converses;
  const parts = [
    { nom: "Hi ha un guanyador", n: v.a_better + v.b_better, color: "var(--accent)", tinta: "#0b0b0b" },
    { nom: "Empat: totes dues bones", n: v.both_good, color: "var(--empat-bo)", tinta: "#0b0b0b" },
    { nom: "Empat: totes dues dolentes", n: v.both_bad, color: "var(--empat-dolent)", tinta: "#0b0b0b" },
  ];
  const c = d3.select("#g-empats");
  c.selectAll("*").remove();
  c.append("div").attr("class", "segments").attr("role", "img")
    .attr("aria-label", parts.map(p => `${p.nom}: ${num(100 * p.n / total)}`).join("; "))
    .selectAll("div").data(parts).join("div")
    .style("flex", p => `${p.n} 1 0`).style("background", p => p.color).style("color", p => p.tinta)
    .text(p => num(100 * p.n / total));
  c.append("ul").attr("class", "llegenda").selectAll("li").data(parts).join("li")
    .html(p => `<i style="background:${p.color}"></i>${p.nom}`);
}

function dibuixaIndex({ models }) {
  const dades = models.filter(m => m.index !== null);
  const fila = 20;
  const l = llenc("#g-index", dades.length * fila + 74, { esq: 178, dreta: 40, dalt: 28, baix: 46 },
    `Índex de preferència de ${dades.length} models, del més alt, ${dades[0].nom}, al més baix, ${dades.at(-1).nom}`);
  const x = d3.scaleLinear([34, 68], [l.esq, l.dreta]);
  eixX(l, x, [40, 50, 60], d => num(d), "Índex de preferència");
  referencia(l, x(50), "50 = com els rivals");
  dades.forEach((m, i) => {
    const y = l.dalt + fila * (i + .5), g = l.svg.append("g");
    const color = m.ic_inf > 50 ? "var(--accent)" : "var(--context)";
    g.append("text").attr("class", "nom").attr("x", l.esq - 10).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end").text(m.nom);
    puntInterval(g, x, y, { ...m, valor: m.index }, color);
    if (i === 0 || i === dades.length - 1) {
      g.append("text").attr("class", "valor fort").attr("x", x(m.ic_sup) + 6).attr("y", y).attr("dy", ".35em").text(num(m.index));
    }
  });
}

const TEMES = ["Ciència i tecnologia", "Educació i desenvolupament personal", "Vida quotidiana i lleure",
  "Societat i institucions", "Salut i medi ambient", "Economia i activitat professional", "Arts i humanitats"];

function dibuixaTemes({ models, temes }, triat) {
  const general = new Map(models.map(m => [m.id, m]));
  const dades = temes.filter(t => t.index !== null && t.grup !== "Altres")
    .map(t => ({ ...t, dif: t.index - general.get(t.id).index, base: general.get(t.id).index }));
  const estret = d3.select("#g-temes").node().clientWidth < 520;
  const fila = estret ? 58 : 44;
  const l = llenc("#g-temes", TEMES.length * fila + 74, { esq: estret ? 8 : 250, dreta: 12, dalt: 28, baix: 46 },
    `Diferència per tema respecte de l'índex general. Model triat: ${general.get(triat).nom}`);
  const x = d3.scaleLinear([-25, 25], [l.esq, l.dreta]).clamp(true);
  eixX(l, x, [-20, -10, 0, 10, 20], signe, "Punts respecte de l’índex general del model");
  referencia(l, x(0), "igual que en general");
  TEMES.forEach((tema, i) => {
    const y = l.dalt + fila * (i + (estret ? .68 : .5));
    const nom = l.svg.append("text").attr("class", "nom").text(tema);
    if (estret) nom.attr("x", l.esq).attr("y", y - 18);
    else nom.attr("x", l.esq - 12).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end");
    const files = dades.filter(d => d.grup === tema);
    l.svg.append("g").selectAll("circle").data(files.filter(d => d.id !== triat)).join("circle")
      .attr("cx", d => x(d.dif)).attr("cy", y).attr("r", 4).attr("fill", "var(--context)").attr("opacity", .45);
    const t = files.find(d => d.id === triat);
    if (t) {
      puntInterval(l.svg.append("g"), x, y,
        { valor: t.dif, ic_inf: t.ic_inf - t.base, ic_sup: t.ic_sup - t.base }, "var(--accent)", 6);
    } else {
      l.svg.append("text").attr("x", l.dreta).attr("y", y - 10).attr("text-anchor", "end").text("menys de 30 casos");
    }
  });
}

function dibuixaRapidesa({ rapidesa }) {
  const dades = rapidesa.per_diferencia;
  const fila = 40;
  const l = llenc("#g-rapidesa", dades.length * fila + 74, { esq: 92, dreta: 44, dalt: 28, baix: 46 },
    "Percentatge de victòries del model que comença abans, per franges de diferència");
  const x = d3.scaleLinear([36, 56], [l.esq, l.dreta]);
  eixX(l, x, [40, 45, 50, 55], d => `${num(d)}%`, "Vegades que guanya el més ràpid");
  referencia(l, x(50), "meitat i meitat");
  dades.forEach((d, i) => {
    const y = l.dalt + fila * (i + .5), g = l.svg.append("g");
    g.append("text").attr("class", "nom").attr("x", l.esq - 10).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end").text(d.franja);
    puntInterval(g, x, y, { ...d, valor: d.pct }, d.ic_sup < 50 ? "var(--accent)" : "var(--context)", 6);
    g.append("text").attr("class", "valor").attr("x", x(d.pct)).attr("y", y - 11).attr("text-anchor", "middle").text(`${num(d.pct)}%`);
  });
}

function dibuixaEnergia({ models }) {
  const dades = models.filter(m => m.wh_1000 !== null);
  const l = llenc("#g-energia", 440, { esq: 36, dreta: 14, dalt: 24, baix: 46 },
    "Diagrama de dispersió: energia estimada per 1.000 tokens i índex de preferència de cada model");
  const x = d3.scaleLog([.06, 40], [l.esq, l.dreta]);
  const y = d3.scaleLinear([38, 64], [l.baix, l.dalt]);
  eixX(l, x, [.1, .3, 1, 3, 10, 30], d => num(d, d < 1 ? 1 : 0), "Wh estimats per 1.000 tokens");
  l.svg.append("g").selectAll("g").data([40, 45, 50, 55, 60]).join("g").call(g => {
    g.append("line").attr("x1", l.esq).attr("x2", l.dreta).attr("y1", y).attr("y2", y).attr("stroke", "var(--graella)");
    g.append("text").attr("x", l.esq - 8).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end").text(d => num(d));
  });
  l.svg.append("text").attr("x", 0).attr("y", 12).text("Índex de preferència");
  const eficients = dades.filter(m => m.eficient).sort((a, b) => a.wh_1000 - b.wh_1000);
  l.svg.append("path").datum(eficients).attr("fill", "none").attr("stroke", "var(--accent)").attr("stroke-width", 2).attr("opacity", .4)
    .attr("d", d3.line(m => x(m.wh_1000), m => y(m.index_energia)));
  l.svg.append("g").selectAll("circle").data(d3.sort(dades, m => m.eficient)).join("circle")
    .attr("cx", m => x(m.wh_1000)).attr("cy", m => y(m.index_energia)).attr("r", m => m.eficient ? 6 : 5)
    .attr("fill", m => m.eficient ? "var(--accent)" : "var(--context)")
    .attr("stroke", "var(--superficie)").attr("stroke-width", 2);
  const estret = l.ample < 520;
  const lloc = {
    "Gemma 4 26B A4B": [-6, -20, "start"], "Mistral Small 4": [-10, -13, "end"],
    "Gemini 3.7 Flash": [8, 22, "start"], "Kimi K3": [-10, 4, "end"],
  };
  const pos = m => lloc[m.nom] ?? [-10, -8, "end"];
  const etiquetats = estret 
    ? ["Mistral Medium 3.5", "Claude Opus 5.5", "Kimi K3"] : [...eficients.map(m => m.nom), "Kimi K3"];
  l.svg.append("g").selectAll("text").data(dades.filter(m => etiquetats.includes(m.nom))).join("text")
    .attr("class", "nom").attr("x", m => x(m.wh_1000) + pos(m)[0]).attr("y", m => y(m.index_energia) + pos(m)[1])
    .attr("text-anchor", m => pos(m)[2]).text(m => m.nom.replace(" A4B", ""));
}

function omplTextos(d, r) {
  const amb = d.models.filter(m => m.index !== null);
  const per = nom => d.models.find(m => m.nom === nom);
  const opus = per("Claude Opus 5.5"), mistral = per("Mistral Medium 3.5");
  const textos = {
    maxim: num(amb[0].index), minim: num(amb.at(-1).index),
    rang_observat: num(r.temes.rang_observat, 1), rang_atzar: num(r.temes.rang_atzar, 1),
    rapid: `${num(d.rapidesa.global.pct, 1)}%`, rapid_igual: `${num(r.rapid_igual_model.pct, 1)}%`,
    rao: num(per("Kimi K3").wh_1000 / per("Gemma 4 26B A4B").wh_1000),
    n_eficients: ["zero", "un", "dos", "tres", "quatre", "cinc", "sis", "set", "vuit"][d.models.filter(m => m.eficient).length],
    salt_index: num(r.salt.dif, 1),
    salt_energia: num(opus.wh_1000 / mistral.wh_1000),
  };
  document.querySelectorAll("[data-text]").forEach(e => { e.textContent = textos[e.dataset.text]; });
  document.querySelector("[data-xifra=converses]").textContent = num(d.meta.converses);
  document.querySelector("[data-xifra=models]").textContent = num(amb.length);
}

async function inicia() {
  const [d, r] = await Promise.all([d3.json("data/resum.json"), d3.json("data/robustesa.json")]);
  omplTextos(d, r);
  const tria = document.querySelector("#tria-model");
  for (const m of d3.sort(d.models.filter(m => m.index !== null), m => m.nom)) tria.add(new Option(m.nom, m.id));
  tria.value = "mistral-medium-3-5";
  const dibuixa = () => {
    dibuixaEmpats(d); dibuixaIndex(d); dibuixaTemes(d, tria.value); dibuixaRapidesa(d); dibuixaEnergia(d);
  };
  dibuixa();
  tria.addEventListener("change", () => dibuixaTemes(d, tria.value));
  let ample = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== ample) { ample = innerWidth; dibuixa(); } });
}

inicia().catch(e => {
  const caixa = document.querySelector("#error");
  caixa.hidden = false;
  caixa.textContent = "No s’han pogut carregar les dades. Obre la pàgina des d’un servidor web, no directament del disc.";
  console.error(e);
});
