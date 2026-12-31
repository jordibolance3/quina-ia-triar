/* Quina IA triar? — gràfics i interacció.
   Un sol model triat (estat.triat) es ressalta en taronja a tota la pàgina. */
"use strict";

const Z = 1.959963984540054;
const estat = { triat: "claude-opus-5.5", rival: "mistral-medium-3-5", vista: "diferencia" };
let dades, perId;

const num = (x, d = 0) => new Intl.NumberFormat("ca-ES", {
  minimumFractionDigits: d, maximumFractionDigits: d, useGrouping: "always",
}).format(x);
const signe = (x, d = 0) => (x > 0 ? "+" : x < 0 ? "−" : "") + num(Math.abs(x), d);
/** Energia i temps: més decimals com més petit és el valor. */
const petit = x => num(x, x < 1 ? 2 : x < 10 ? 1 : 0);
const nomCurt = m => m.nom.replace(" A4B", "");
const sensMoviment = matchMedia("(prefers-reduced-motion: reduce)");

/* ---------- Peces comunes ---------- */

/** Crea un SVG que ocupa l'amplada real del contenidor, sense escalar el text. */
function llenc(id, alt, marge) {
  const cont = d3.select(id);
  cont.selectAll("svg").remove();
  const ample = cont.node().clientWidth;
  const svg = cont.append("svg").attr("viewBox", [0, 0, ample, alt]).attr("height", alt).attr("aria-hidden", "true");
  return { svg, ample, alt, esq: marge.esq, dreta: ample - marge.dreta, dalt: marge.dalt, baix: alt - marge.baix };
}

function eixX(l, x, valors, format, titol) {
  const g = l.svg.append("g");
  g.selectAll("line").data(valors).join("line")
    .attr("x1", x).attr("x2", x).attr("y1", l.dalt).attr("y2", l.baix).attr("stroke", "var(--graella)");
  g.selectAll("text").data(valors).join("text")
    .attr("x", x).attr("y", l.baix + 18).attr("text-anchor", "middle").text(format);
  g.append("text").attr("x", (l.esq + l.dreta) / 2).attr("y", l.baix + 38).attr("text-anchor", "middle").text(titol);
}

function referencia(l, x, text) {
  l.svg.append("line").attr("x1", x).attr("x2", x).attr("y1", l.dalt).attr("y2", l.baix)
    .attr("stroke", "var(--tinta-2)").attr("stroke-width", 1.5).attr("stroke-dasharray", "6 4");
  l.svg.append("text").attr("x", x).attr("y", l.dalt - 8).attr("text-anchor", "middle").text(text);
}

/** Nom de fila: a l'esquerra del gràfic o, si és estret, damunt de la fila. */
function nomFila(l, text, y, estret, fort) {
  const t = l.svg.append("text").attr("class", fort ? "nom fort" : "nom").text(text);
  if (estret) t.attr("x", 0).attr("y", y - 18);
  else t.attr("x", l.esq - 12).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end");
}

/** Punt amb interval del 95%: la forma comuna de les preguntes 1, 2 i 3. */
function puntInterval(sel, x, y, d, color, r = 5) {
  const g = sel.append("g");
  g.append("line").attr("x1", x(d.ic_inf)).attr("x2", x(d.ic_sup)).attr("y1", y).attr("y2", y)
    .attr("stroke", color).attr("stroke-width", 2).attr("stroke-linecap", "round").attr("opacity", .55);
  g.append("circle").attr("cx", x(d.valor)).attr("cy", y).attr("r", r)
    .attr("fill", color).attr("stroke", "var(--superficie)").attr("stroke-width", 2);
  return g;
}

/* ---------- Detall amb cursor, tacte i teclat ---------- */

const detall = d3.select("#detall");
const anunci = document.querySelector("#anunci");
const grafics = new Map();

/** Marques d'un gràfic: {x, y, titol, files: [[nom, valor]], id?, teclat?}.
    abast "fila" agafa tota la franja horitzontal; "punt", el punt més proper. */
function interactiu(id, marques, abast, etiqueta) {
  const cont = document.querySelector(id);
  const nou = !grafics.has(id);
  grafics.set(id, { marques, abast, actual: null });
  cont.setAttribute("aria-label", etiqueta);
  if (!nou) return;
  cont.tabIndex = 0;
  cont.setAttribute("role", "application");

  const propera = ev => {
    const g = grafics.get(id), svg = cont.querySelector("svg");
    const [px, py] = d3.pointer(ev, svg);
    const dist = m => g.abast === "fila" ? Math.abs(m.y - py) : Math.hypot(m.x - px, m.y - py) - (m.teclat && m.principal ? 4 : 0);
    const m = d3.least(g.marques, dist);
    return m && dist(m) <= (g.abast === "fila" ? m.mig : 26) ? m : null;
  };
  cont.addEventListener("pointermove", ev => {
    if (ev.pointerType === "touch") return;
    const m = propera(ev);
    cont.classList.toggle("clicable", !!m?.id);
    m ? mostra(id, m) : amaga();
  });
  cont.addEventListener("pointerleave", ev => { if (ev.pointerType !== "touch") amaga(); });
  cont.addEventListener("click", ev => {
    const m = propera(ev);
    if (!m) return amaga();
    if (m.id) tria(m.id);
    mostra(id, m);
  });
  cont.addEventListener("focus", () => {
    if (cont.matches(":focus-visible")) ves(id, 0, true);
  });
  cont.addEventListener("blur", amaga);
  cont.addEventListener("keydown", ev => {
    const pas = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Home: -Infinity, End: Infinity }[ev.key];
    if (pas) { ev.preventDefault(); ves(id, pas); }
    if (ev.key === "Enter" || ev.key === " ") {
      const m = grafics.get(id).actual;
      if (m?.id) {
        ev.preventDefault();
        tria(m.id);
        const igual = grafics.get(id).marques.find(n => n.clau === m.clau) ?? m;
        mostra(id, igual);
        anunci.textContent = `${perId.get(m.id).nom}, ressaltat a tota la pàgina`;
      }
    }
  });
}

/** Mou el focus de teclat dins d'un gràfic. */
function ves(id, pas, inici = false) {
  const g = grafics.get(id), llista = g.marques.filter(m => m.teclat);
  const ara = llista.findIndex(m => m.clau === g.actual?.clau);
  const primer = Math.max(0, llista.findIndex(m => m.principal));
  const i = inici ? primer : Math.max(0, Math.min(llista.length - 1, ara < 0 ? primer : ara + pas));
  const m = llista[i];
  const y = document.querySelector(`${id} svg`).getBoundingClientRect().top + m.y;
  if (y < 130 || y > innerHeight - 90) scrollBy(0, y - innerHeight / 2);
  mostra(id, m);
  anunci.textContent = `${m.titol}. ${m.files.map(f => f.join(": ")).join(". ")}`;
}

function mostra(id, m) {
  const g = grafics.get(id), svg = d3.select(id).select("svg");
  if (g.actual !== m) {
    d3.selectAll(".anell").remove();
    svg.append("circle").attr("class", "anell").attr("cx", m.x).attr("cy", m.y).attr("r", 10);
    detall.selectAll("*").remove();
    detall.append("strong").text(m.titol);
    const files = detall.append("dl").selectAll("div").data(m.files).join("div");
    files.append("dt").text(f => f[0]);
    files.append("dd").text(f => f[1]);
    g.actual = m;
  }
  detall.attr("hidden", null);
  const caixa = svg.node().getBoundingClientRect(), t = detall.node().getBoundingClientRect();
  const x = caixa.left + m.x, y = caixa.top + m.y;
  const esq = x + 18 + t.width < innerWidth - 8 ? x + 18 : Math.max(8, x - 18 - t.width);
  const sobreposat = esq < x && esq + t.width > x - 10;
  const dalt = sobreposat
    ? (y - t.height - 18 > 70 ? y - t.height - 18 : y + 18)
    : Math.min(innerHeight - t.height - 8, Math.max(8, y - t.height / 2));
  detall.style("left", `${esq}px`).style("top", `${dalt}px`);
}

function amaga() {
  detall.attr("hidden", true);
  d3.selectAll(".anell").remove();
  for (const g of grafics.values()) g.actual = null;
}

/* ---------- Pregunta 1 ---------- */

function dibuixaEmpats() {
  const v = dades.meta.vots, total = dades.meta.converses;
  const parts = [
    { nom: "Hi ha un guanyador", n: v.a_better + v.b_better, color: "var(--accent)" },
    { nom: "Empat: totes dues bones", n: v.both_good, color: "var(--empat-bo)" },
    { nom: "Empat: totes dues dolentes", n: v.both_bad, color: "var(--empat-dolent)" },
  ];
  const c = d3.select("#g-empats");
  c.selectAll("*").remove();
  c.append("div").attr("class", "segments").attr("role", "img")
    .attr("aria-label", parts.map(p => `${p.nom}: ${num(100 * p.n / total)} de cada 100`).join("; "))
    .selectAll("div").data(parts).join("div")
    .style("flex", p => `${p.n} 1 0`).style("background", p => p.color).text(p => num(100 * p.n / total));
  const li = c.append("ul").attr("class", "llegenda").selectAll("li").data(parts).join("li");
  li.append("i").style("background", p => p.color);
  li.append("span").text(p => `${p.nom} (${num(p.n)})`);
}

function dibuixaIndex() {
  const llista = dades.models.filter(m => m.index !== null), fila = 20;
  const estret = document.querySelector("#g-index").clientWidth < 520;
  const l = llenc("#g-index", llista.length * fila + 74, { esq: estret ? 164 : 178, dreta: estret ? 22 : 40, dalt: 28, baix: 46 });
  const x = d3.scaleLinear([34, 68], [l.esq, l.dreta]);
  eixX(l, x, [40, 50, 60], d => num(d), "Índex de preferència");
  referencia(l, x(50), "50 = com els rivals");
  const marques = llista.map((m, i) => {
    const y = l.dalt + fila * (i + .5), triat = m.id === estat.triat, g = l.svg.append("g");
    nomFila(l, m.nom, y, false, triat);
    puntInterval(g, x, y, { ...m, valor: m.index },
      triat ? "var(--triat)" : m.ic_inf > 50 ? "var(--accent)" : "var(--context)", triat ? 6 : 5);
    if (triat || i === 0 || i === llista.length - 1) {
      g.append("text").attr("class", "valor fort").attr("x", x(m.ic_sup) + 6).attr("y", y).attr("dy", ".35em").text(num(m.index));
    }
    return {
      x: x(m.index), y, mig: fila / 2, id: m.id, clau: m.id, teclat: true, principal: triat, titol: m.nom,
      files: [["Posició", `${i + 1} de ${llista.length}`],
        ["Índex", `${num(m.index, 1)} (de ${num(m.ic_inf, 1)} a ${num(m.ic_sup, 1)})`],
        ["Victòries", num(m.victories)], ["Empats", num(m.both_good + m.both_bad)], ["Derrotes", num(m.derrotes)]],
    };
  });
  interactiu("#g-index", marques, "fila",
    "Gràfic de l’índex de preferència. Fes servir les fletxes per recórrer els models i Intro per ressaltar-ne un.");
}

/* ---------- Pregunta 2 ---------- */

const TEMES = ["Ciència i tecnologia", "Educació i desenvolupament personal", "Vida quotidiana i lleure",
  "Societat i institucions", "Salut i medi ambient", "Economia i activitat professional", "Arts i humanitats"];
let temesAnterior = null;

function dibuixaTemes() {
  const model = perId.get(estat.triat);
  const llista = dades.temes.filter(t => t.index !== null && TEMES.includes(t.grup)).map(t => {
    const base = perId.get(t.id).index;
    return { ...t, valor: t.index - base, inf: t.ic_inf - base, sup: t.ic_sup - base };
  });
  const estret = document.querySelector("#g-temes").clientWidth < 520, fila = estret ? 58 : 44;
  const l = llenc("#g-temes", TEMES.length * fila + 74, { esq: estret ? 8 : 250, dreta: 12, dalt: 28, baix: 46 });
  const x = d3.scaleLinear([-25, 25], [l.esq, l.dreta]).clamp(true);
  eixX(l, x, [-20, -10, 0, 10, 20], d => signe(d), "Punts respecte de l’índex general del model");
  referencia(l, x(0), "igual que en general");
  const marques = [], nou = new Map();
  TEMES.forEach((tema, i) => {
    const y = l.dalt + fila * (i + (estret ? .68 : .5));
    nomFila(l, tema, y, estret);
    const files = llista.filter(d => d.grup === tema);
    l.svg.append("g").selectAll("circle").data(files.filter(d => d.id !== estat.triat)).join("circle")
      .attr("cx", d => x(d.valor)).attr("cy", y).attr("r", 4).attr("fill", "var(--context)").attr("opacity", .45);
    for (const d of files) {
      const triat = d.id === estat.triat;
      marques.push({
        x: x(d.valor), y, id: d.id, clau: `${d.id}|${tema}`, teclat: triat, principal: triat,
        titol: `${perId.get(d.id).nom} · ${tema}`,
        files: [["Índex en aquest tema", num(d.index, 1)],
          ["Respecte del general", `${signe(d.valor, 1)} (de ${signe(d.inf, 1)} a ${signe(d.sup, 1)})`],
          ["Comparacions", num(d.n)]],
      });
    }
    const t = files.find(d => d.id === estat.triat);
    if (!t) {
      l.svg.append("text").attr("x", l.dreta).attr("y", y + (estret ? 20 : -10)).attr("text-anchor", "end").text("menys de 30 casos");
      return;
    }
    nou.set(tema, x(t.valor));
    const g = puntInterval(l.svg, x, y, { valor: t.valor, ic_inf: t.inf, ic_sup: t.sup }, "var(--triat)", 6);
    const abans = temesAnterior?.ample === l.ample ? temesAnterior.x.get(tema) : undefined;
    if (abans !== undefined && !sensMoviment.matches) {
      g.attr("transform", `translate(${abans - x(t.valor)},0)`).transition().duration(450).attr("transform", "translate(0,0)");
    }
  });
  temesAnterior = { ample: l.ample, x: nou };
  document.querySelector("#nom-temes").textContent = `en taronja, ${model.nom}`;
  interactiu("#g-temes", marques, "punt",
    `Diferència de ${model.nom} a cada tema. Fes servir les fletxes per recórrer els temes.`);
}

/* ---------- Pregunta 3 ---------- */

function dibuixaRapidesa() {
  const perTema = estat.vista === "tema";
  const llista = perTema
    ? [...TEMES, "Altres"].map(g => dades.rapidesa.per_grup.find(d => d.grup === g)).map(d => ({ ...d, nom: d.grup }))
    : dades.rapidesa.per_diferencia.map(d => ({ ...d, nom: d.franja }));
  const estret = perTema && document.querySelector("#g-rapidesa").clientWidth < 520, fila = estret ? 58 : 44;
  const l = llenc("#g-rapidesa", llista.length * fila + 74,
    { esq: estret ? 8 : perTema ? 250 : 92, dreta: estret ? 12 : 30, dalt: 28, baix: 46 });
  const x = d3.scaleLinear([30, 56], [l.esq, l.dreta]);
  eixX(l, x, [30, 35, 40, 45, 50, 55], d => `${num(d)}%`, "Vegades que guanya el que comença abans");
  referencia(l, x(50), "meitat i meitat");
  const marques = llista.map((d, i) => {
    const y = l.dalt + fila * (i + (estret ? .68 : .55)), clar = d.ic_sup < 50;
    nomFila(l, d.nom, y, estret);
    puntInterval(l.svg, x, y, { ...d, valor: d.pct }, clar ? "var(--accent)" : "var(--context)", 6);
    l.svg.append("text").attr("class", "valor").attr("x", x(d.pct)).attr("y", y + (estret ? 21 : -11)).attr("text-anchor", "middle").text(`${num(d.pct)}%`);
    return {
      x: x(d.pct), y, mig: fila / 2, clau: d.nom, teclat: true,
      titol: perTema ? d.nom : `Avantatge: ${d.nom}`,
      files: [["Guanya el que comença abans", `${num(d.pct, 1)}%`],
        ["Marge d’error", `de ${num(d.ic_inf, 1)}% a ${num(d.ic_sup, 1)}%`], ["Comparacions", num(d.n)]],
    };
  });
  document.querySelector("#titol-rapidesa").textContent = perTema ? "segons el tema" : "segons quant s’avança";
  interactiu("#g-rapidesa", marques, "fila",
    "Victòries del model que comença abans. Fes servir les fletxes per recórrer les files.");
}

/* ---------- Pregunta 4 ---------- */

function dibuixaEnergia() {
  const llista = d3.sort(dades.models.filter(m => m.wh_1000 !== null), m => m.wh_1000);
  const l = llenc("#g-energia", 440, { esq: 36, dreta: 14, dalt: 24, baix: 46 });
  const x = d3.scaleLog([.06, 40], [l.esq, l.dreta]), y = d3.scaleLinear([38, 64], [l.baix, l.dalt]);
  eixX(l, x, [.1, .3, 1, 3, 10, 30], d => num(d, d < 1 ? 1 : 0), "Wh estimats per 1.000 tokens");
  l.svg.append("g").selectAll("g").data([40, 45, 50, 55, 60]).join("g").call(g => {
    g.append("line").attr("x1", l.esq).attr("x2", l.dreta).attr("y1", y).attr("y2", y).attr("stroke", "var(--graella)");
    g.append("text").attr("x", l.esq - 8).attr("y", y).attr("dy", ".35em").attr("text-anchor", "end").text(d => num(d));
  });
  l.svg.append("text").attr("x", 0).attr("y", 12).text("Índex de preferència");
  const eficients = llista.filter(m => m.eficient);
  l.svg.append("path").attr("fill", "none").attr("stroke", "var(--accent)").attr("stroke-width", 2).attr("opacity", .4)
    .attr("d", d3.line(m => x(m.wh_1000), m => y(m.index_energia))(eficients));
  const pes = m => m.id === estat.triat ? 2 : m.eficient ? 1 : 0;
  l.svg.append("g").selectAll("circle").data(d3.sort(llista, pes)).join("circle")
    .attr("cx", m => x(m.wh_1000)).attr("cy", m => y(m.index_energia)).attr("r", m => [5, 6, 8][pes(m)])
    .attr("fill", m => ["var(--context)", "var(--accent)", "var(--triat)"][pes(m)])
    .attr("stroke", "var(--superficie)").attr("stroke-width", 2);

  const triat = perId.get(estat.triat);
  const noms = l.ample < 520
    ? ["Claude Opus 5.5", "Kimi K3", "Mistral Medium 3.5", "Gemma 4 26B A4B"]
    : ["Claude Opus 5.5", "Kimi K3", ...eficients.map(m => m.nom)];
  const etiquetes = new Set([triat, ...noms.map(n => llista.find(m => m.nom === n))]);
  posaEtiquetes(l, [...etiquetes], triat, {
    punts: llista.map(m => [x(m.wh_1000), y(m.index_energia)]),
    linia: d3.pairs(eficients).flatMap(([a, b]) => d3.range(0, 1, .05).map(k => [
      x(a.wh_1000) + k * (x(b.wh_1000) - x(a.wh_1000)), y(a.index_energia) + k * (y(b.index_energia) - y(a.index_energia))])),
    eix: [40, 45, 50, 55, 60].map(v => ({ x0: 0, x1: l.esq - 4, y0: y(v) - 8, y1: y(v) + 8 })),
    lloc: m => [x(m.wh_1000), y(m.index_energia)],
  });

  interactiu("#g-energia", llista.map(m => ({
    x: x(m.wh_1000), y: y(m.index_energia), id: m.id, clau: m.id, teclat: true, principal: m.id === estat.triat, titol: m.nom,
    files: [["Índex de preferència", num(m.index_energia, 1)], ["Energia per 1.000 tokens", `${petit(m.wh_1000)} Wh`],
      ["Energia d’una resposta típica", `${petit(m.wh_resposta)} Wh`], ["És dels més eficients", m.eficient ? "sí" : "no"]],
  })), "punt", "Energia i preferència de cada model, de menys a més energia. Fes servir les fletxes per recórrer els models i Intro per ressaltar-ne un.");
}

/** Posa cada nom al lloc més lliure del voltant del seu punt. El model triat va primer;
    els altres no es mostren si només hi caben a sobre d'un altre text. */
function posaEtiquetes(l, models, triat, { punts, linia, eix, lloc }) {
  const opcions = [[-12, -8, "end"], [12, -8, "start"], [-12, 5, "end"], [12, 5, "start"], [12, 20, "start"],
    [-12, 20, "end"], [0, -16, "middle"], [0, 26, "middle"], [-6, -22, "end"], [6, -22, "start"]];
  const ocupat = [...eix];
  const dins = (c, [px, py], r) => px > c.x0 - r && px < c.x1 + r && py > c.y0 - r && py < c.y1 + r;
  for (const m of models) {
    const [px, py] = lloc(m);
    const text = l.svg.append("text").attr("class", m === triat ? "nom fort" : "nom").text(nomCurt(m));
    const ample = text.node().getComputedTextLength();
    const proves = opcions.map(([dx, dy, ancora]) => {
      const x0 = px + dx - { end: ample, start: 0, middle: ample / 2 }[ancora], cy = py + dy;
      const c = { x0, x1: x0 + ample, y0: cy - 11, y1: cy + 3 };
      const xoca = ocupat.some(o => o.x0 < c.x1 && o.x1 > c.x0 && o.y0 < c.y1 && o.y1 > c.y0) || c.x0 < 0 || c.x1 > l.ample;
      const cost = (xoca ? 100 : 0) + 2 * punts.filter(p => dins(c, p, 5)).length + linia.filter(p => dins(c, p, 1)).length;
      return { c, cy, cost };
    });
    const millor = d3.least(proves, p => p.cost);
    if (millor.cost >= 100 && m !== triat) { text.remove(); continue; }
    text.attr("x", millor.c.x0).attr("y", millor.cy);
    ocupat.push(millor.c);
  }
}

/* ---------- Comparador ---------- */

const INDICADORS = [
  { nom: "Índex de preferència", ajuda: "Més alt, agrada més", valor: m => m.index, text: m => num(m.index, 1), escala: d3.scaleLinear },
  { nom: "Empats", ajuda: "Percentatge de les seves comparacions", valor: m => 100 * (m.both_good + m.both_bad) / m.n, text: m => `${num(100 * (m.both_good + m.both_bad) / m.n)}%`, escala: d3.scaleLinear },
  { nom: "Energia per 1.000 tokens", ajuda: "Wh estimats, escala logarítmica", valor: m => m.wh_1000, text: m => petit(m.wh_1000), escala: d3.scaleLog },
  { nom: "Energia d’una resposta típica", ajuda: "Wh estimats, escala logarítmica", valor: m => m.wh_resposta, text: m => petit(m.wh_resposta), escala: d3.scaleLog },
  { nom: "Espera fins que comença", ajuda: "Segons, escala logarítmica", valor: m => m.latencia_mediana, text: m => petit(m.latencia_mediana), escala: d3.scaleLog },
];

/** Diferència d'índex a - b amb el marge del 95%, a partir dels marges de cada model. */
function diferencia(a, b) {
  const error = m => (m.ic_sup - m.ic_inf) / 2;
  const dif = a.index - b.index, marge = Math.hypot(error(a), error(b));
  return { dif, inf: dif - marge, sup: dif + marge, clara: Math.abs(dif) > marge };
}

function veredicte(a, b) {
  const d = diferencia(a, b), [mes, menys] = d.dif >= 0 ? [a, b] : [b, a], punts = num(Math.abs(d.dif), 1);
  const agrada = d.clara
    ? `${mes.nom} agrada més que ${menys.nom}: ${punts} punts d’índex de diferència, més que el marge d’error.`
    : Math.abs(d.dif) < .05 ? `${a.nom} i ${b.nom} agraden igual: tenen el mateix índex.`
    : `No es pot dir quin agrada més: ${mes.nom} té ${punts} punts d’índex més que ${menys.nom}, però la diferència cau dins del marge d’error.`;
  const [gasta, estalvia] = a.wh_1000 >= b.wh_1000 ? [a, b] : [b, a], rao = gasta.wh_1000 / estalvia.wh_1000;
  const energia = rao < 1.05
    ? "L’energia estimada per 1.000 tokens és pràcticament la mateixa."
    : `Per cada 1.000 tokens, l’energia estimada de ${gasta.nom} és ${num(rao, rao < 10 ? 1 : 0)} vegades la de ${estalvia.nom}.`;
  return `${agrada} ${energia}`;
}

function dibuixaComparador() {
  const a = perId.get(estat.triat), b = perId.get(estat.rival);
  const tots = dades.models.filter(m => m.index !== null);
  d3.select("#veredicte").text(veredicte(a, b));
  d3.select("#cap-a").text(a.nom);
  d3.select("#cap-b").text(b.nom);
  const files = d3.select("#comparador tbody").selectAll("tr").data(INDICADORS).join(ent => {
    const tr = ent.append("tr").attr("role", "row");
    const th = tr.append("th").attr("scope", "row").attr("role", "rowheader");
    th.append("span").text(d => d.nom);
    th.append("small").text(d => d.ajuda);
    tr.append("td").attr("role", "cell").attr("class", "a");
    tr.append("td").attr("role", "cell").attr("class", "b");
    tr.append("td").attr("role", "cell").attr("class", "tira").attr("aria-hidden", "true");
    return tr;
  });
  files.select(".a").text(d => d.text(a));
  files.select(".b").text(d => d.text(b));
  files.select(".tira").each(function (d) {
    const cel = d3.select(this);
    cel.selectAll("svg").remove();
    const ample = this.clientWidth, x = d.escala(d3.extent(tots, d.valor), [8, ample - 8]);
    const svg = cel.append("svg").attr("viewBox", [0, 0, ample, 28]).attr("height", 28);
    svg.append("line").attr("x1", 8).attr("x2", ample - 8).attr("y1", 14).attr("y2", 14).attr("stroke", "var(--graella)");
    svg.selectAll(".tic").data(tots).join("line").attr("class", "tic")
      .attr("x1", m => x(d.valor(m))).attr("x2", m => x(d.valor(m))).attr("y1", 9).attr("y2", 19)
      .attr("stroke", "var(--context)").attr("opacity", .5);
    svg.append("rect").attr("x", x(d.valor(b)) - 5).attr("y", 9).attr("width", 10).attr("height", 10)
      .attr("fill", "var(--tinta)").attr("stroke", "var(--superficie)").attr("stroke-width", 2);
    svg.append("circle").attr("cx", x(d.valor(a))).attr("cy", 14).attr("r", 6)
      .attr("fill", "var(--triat)").attr("stroke", "var(--superficie)").attr("stroke-width", 2);
  });
}

/* ---------- Estat i arrencada ---------- */

function sincronitza() {
  document.querySelectorAll("[data-tria=triat]").forEach(s => { s.value = estat.triat; });
  document.querySelector("[data-tria=rival]").value = estat.rival;
}

/** Canvia el model triat; si coincideix amb el rival, s'intercanvien. */
function tria(id, quin = "triat") {
  const altre = quin === "triat" ? "rival" : "triat";
  if (id === estat[quin]) return;
  if (id === estat[altre]) estat[altre] = estat[quin];
  estat[quin] = id;
  sincronitza();
  dibuixaIndex(); dibuixaTemes(); dibuixaEnergia(); dibuixaComparador();
}

function dibuixaTot() {
  amaga();
  dibuixaEmpats(); dibuixaIndex(); dibuixaTemes(); dibuixaRapidesa(); dibuixaEnergia(); dibuixaComparador();
}

function omplTextos(r) {
  const amb = dades.models.filter(m => m.index !== null);
  const per = nom => dades.models.find(m => m.nom === nom);
  const textos = {
    converses: num(dades.meta.converses), models: num(amb.length),
    maxim: num(amb[0].index), minim: num(amb.at(-1).index),
    rang_observat: num(r.temes.rang_observat, 1), rang_atzar: num(r.temes.rang_atzar, 1),
    rapid: `${num(dades.rapidesa.global.pct, 1)}%`, rapid_igual: `${num(r.rapid_igual_model.pct, 1)}%`,
    rao: num(per("Kimi K3").wh_1000 / per("Gemma 4 26B A4B").wh_1000),
    n_eficients: ["zero", "un", "dos", "tres", "quatre", "cinc", "sis", "set", "vuit"][amb.filter(m => m.eficient).length],
    salt_index: num(r.salt.dif, 1),
    salt_energia: num(per("Claude Opus 5.5").wh_1000 / per("Mistral Medium 3.5").wh_1000),
  };
  document.querySelectorAll("[data-text]").forEach(e => { e.textContent = textos[e.dataset.text]; });
}

async function inicia() {
  const [d, r] = await Promise.all([d3.json("data/resum.json"), d3.json("data/robustesa.json")]);
  dades = d;
  perId = new Map(d.models.map(m => [m.id, m]));
  omplTextos(r);

  const grups = d3.sort(d3.groups(d.models.filter(m => m.index !== null), m => m.organitzacio), g => g[0].toLowerCase());
  document.querySelectorAll("[data-tria]").forEach(s => {
    for (const [org, models] of grups) {
      const g = document.createElement("optgroup");
      g.label = org;
      for (const m of d3.sort(models, m => m.nom)) g.append(new Option(m.nom, m.id));
      s.append(g);
    }
    s.addEventListener("change", () => tria(s.value, s.dataset.tria));
  });
  document.querySelectorAll("[name=vista]").forEach(e => e.addEventListener("change", () => {
    estat.vista = e.value;
    amaga();
    dibuixaRapidesa();
  }));
  sincronitza();
  dibuixaTot();

  addEventListener("keydown", ev => { if (ev.key === "Escape") amaga(); });
  addEventListener("scroll", () => {
    const actiu = [...grafics].find(([, g]) => g.actual);
    if (!actiu) return;
    // Amb el teclat, el detall segueix la marca; amb el cursor, s'amaga.
    document.activeElement?.matches(".grafic:focus-visible") ? mostra(actiu[0], actiu[1].actual) : amaga();
  }, { passive: true });
  document.addEventListener("pointerdown", ev => { if (!ev.target.closest(".grafic")) amaga(); });
  let ample = innerWidth;
  addEventListener("resize", () => { if (innerWidth !== ample) { ample = innerWidth; dibuixaTot(); } });
}

inicia().catch(e => {
  const caixa = document.querySelector("#error");
  caixa.hidden = false;
  caixa.textContent = "No s’han pogut carregar les dades. Obre la pàgina des d’un servidor web, no directament del disc.";
  console.error(e);
});
