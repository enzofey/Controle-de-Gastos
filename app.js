'use strict';
// Controle de Gastos (PWA). Mesmo banco Supabase do app Delphi.
const SB_URL = 'https://vgkhxrnyxhwamtlfrdwi.supabase.co';
const SB_KEY = 'sb_publishable_XfPjEWPr-9f5WuO7PiJVLw_1Z7KMKVQ'; // chave publica, feita para ficar no app

const $ = id => document.getElementById(id);
const lerLS = (k, pad) => { try { return JSON.parse(localStorage.getItem(k)) ?? pad; } catch { return pad; } };
const gravarLS = (k, v) => localStorage.setItem(k, JSON.stringify(v));

// ---------- datas ----------
const pad2 = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const deIso = s => { const [a, m, d] = s.split('-').map(Number); return new Date(a, m - 1, d); };
const br = d => `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const R$ = v => 'R$ ' + Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() :
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));

// ---------- leitura da frase (igual ao app Delphi) ----------
function tryNumero(s) {
  let t = s.trim();
  if (t.toLowerCase().startsWith('r$')) t = t.slice(2);
  if (!t || !/^[0-9.,]+$/.test(t)) return null;
  const pontos = (t.match(/\./g) || []).length;
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (pontos > 1) t = t.replace(/\./g, '');
  const v = Number(t);
  return Number.isFinite(v) && v > 0 ? v : null;
}
const FILL = ['gastei', 'paguei', 'reais', 'real', 'r$', 'de', 'no', 'na', 'em', 'com', 'o', 'a', 'um', 'uma', 'foi'];
const REGRAS = [
  ['Mercado', 'mercado supermercado feira hortifruti acougue'],
  ['Alimentação', 'lanche restaurante ifood pizza almoço almoco jantar café cafe padaria hamburguer sorvete'],
  ['Transporte', 'uber 99 onibus ônibus gasolina combustivel combustível metro metrô estacionamento pedagio pedágio'],
  ['Moradia', 'aluguel luz agua água internet condominio condomínio gás gas'],
  ['Saúde', 'farmacia farmácia remedio remédio medico médico consulta dentista exame'],
  ['Lazer', 'cinema jogo netflix spotify bar show viagem balada'],
  ['Compras', 'roupa tenis tênis shopping amazon presente'],
];
const DIFICEIS = ['segunda', 'terça', 'terca', 'quarta', 'quinta', 'sexta', 'sábado', 'sabado', 'domingo', 'semana', 'mês', 'mes', 'passado', 'passada', 'anterior', 'amanhã', 'amanha'];

function categoria(desc) {
  const ws = desc.toLowerCase().split(' ');
  for (const [nome, pal] of REGRAS) {
    const ps = pal.split(' ');
    if (ws.some(w => ps.includes(w))) return nome;
  }
  return 'Outros';
}

function parseGasto(texto) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const bruto = { ok: false, valor: null, categoria: '', descricao: texto.trim(), data: iso(hoje) };
  const t = texto.trim().toLowerCase().replace('antes de ontem', 'anteontem').replace('ante ontem', 'anteontem');
  const ps = t.split(' ');
  if (ps.some(w => DIFICEIS.some(d => w === d || w.startsWith(d + '-')))) return bruto;

  const usado = ps.map(() => false);
  let offset = 0, diaMes = 0;
  ps.forEach((w, i) => {
    if (w === 'hoje') usado[i] = true;
    else if (w === 'ontem') { offset = -1; usado[i] = true; }
    else if (w === 'anteontem') { offset = -2; usado[i] = true; }
    else if (w === 'dia' && i < ps.length - 1 && /^\d+$/.test(ps[i + 1]) && +ps[i + 1] >= 1 && +ps[i + 1] <= 31) {
      diaMes = +ps[i + 1]; usado[i] = usado[i + 1] = true;
    }
  });

  let idx = -1, valor = 0;
  for (let i = 0; i < ps.length; i++) {
    if (usado[i]) continue;
    const v = tryNumero(ps[i]);
    if (v !== null) { idx = i; valor = v; break; }
  }
  if (idx < 0) return bruto;

  let data = new Date(hoje); data.setDate(data.getDate() + offset);
  if (diaMes > 0) {
    let a = hoje.getFullYear(), m = hoje.getMonth();
    if (diaMes > hoje.getDate()) { if (m === 0) { m = 11; a--; } else m--; }
    data = new Date(a, m, diaMes);
    if (data.getMonth() !== m) return bruto; // dia invalido neste mes
  }
  const desc = ps.filter((w, i) => i !== idx && !usado[i] && w !== '' && !FILL.includes(w)).join(' ');
  return { ok: true, valor, categoria: categoria(desc), descricao: desc, data: iso(data) };
}

// ---------- login e chamadas ao Supabase ----------
let access = '';
let refreshP = null;

async function guardarTokens(r) {
  const j = await r.json();
  access = j.access_token;
  gravarLS('sessao', { refresh: j.refresh_token, email: j.user?.email || lerLS('sessao', {}).email || '' });
}

async function login(email, senha) {
  const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: email.trim(), password: senha }),
  });
  if (!r.ok) throw new Error(r.status === 400 ? 'Email ou senha inválidos.' : `Erro ${r.status}.`);
  await guardarTokens(r);
}

function renovar() {
  if (refreshP) return refreshP;
  refreshP = (async () => {
    const s = lerLS('sessao', null);
    if (!s?.refresh) throw new Error('login');
    const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: 'POST', headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ refresh_token: s.refresh }),
    });
    if (r.status >= 400 && r.status <= 403) { localStorage.removeItem('sessao'); access = ''; throw new Error('login'); }
    if (!r.ok) throw new Error('rede');
    await guardarTokens(r);
  })().finally(() => { refreshP = null; });
  return refreshP;
}

// Chama a API com o login. Renova o token se der 401.
async function api(caminho, opc = {}) {
  if (!access) await renovar();
  const chamar = () => fetch(SB_URL + caminho, {
    ...opc, headers: { apikey: SB_KEY, Authorization: 'Bearer ' + access, 'Content-Type': 'application/json', ...(opc.headers || {}) },
  });
  let r = await chamar();
  if (r.status === 401) { await renovar(); r = await chamar(); }
  return r;
}

// ---------- fila offline ----------
let pend = lerLS('pend', []);
let remoto = lerLS('remoto', []);
let rels = lerLS('rels', []);
let enviando = false;

async function enviarPend() {
  if (enviando || !pend.length || !navigator.onLine) return;
  enviando = true;
  try {
    while (pend.length) {
      const g = pend[0];
      const r = await api('/rest/v1/gastos?on_conflict=client_id', {
        method: 'POST',
        headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' },
        body: JSON.stringify({
          client_id: g.client_id, texto_original: g.texto, valor: g.valor,
          categoria: g.categoria || null, descricao: g.descricao || null,
          data_gasto: g.data, estado: g.estado,
        }),
      });
      if (!r.ok) throw new Error('recusado ' + r.status);
      pend.shift(); gravarLS('pend', pend);
    }
    await atualizarRemoto();
    status('');
  } catch (e) {
    if (e.message === 'login') mostrarLogin();
    else status('Aguardando envio');
  } finally { enviando = false; desenhar(); }
}

async function atualizarRemoto() {
  const r = await api('/rest/v1/gastos?select=client_id,texto_original,valor,categoria,descricao,data_gasto,estado,criado_em&order=criado_em.desc&limit=40');
  if (!r.ok) return;
  remoto = (await r.json()).reverse();
  gravarLS('remoto', remoto);
  desenhar();
}

// ---------- tela ----------
function status(t) { $('status').textContent = t || (navigator.onLine ? '' : 'Sem internet'); }

function desenhar() {
  const ids = new Set(remoto.map(g => g.client_id));
  const itens = [
    ...remoto.map(g => ({ ts: g.criado_em, g })),
    ...pend.filter(p => !ids.has(p.client_id)).map(p => ({ ts: new Date(p.ts).toISOString(), p })),
    ...rels.map(r => ({ ts: new Date(r.ts).toISOString(), r })),
  ].sort((a, b) => a.ts < b.ts ? -1 : 1);

  const chat = $('chat');
  const colado = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 80;
  chat.replaceChildren();
  for (const it of itens) {
    const d = document.createElement('div');
    if (it.r) {
      d.className = 'msg pdf';
      d.textContent = `PDF ${it.r.title} (toque para abrir)`;
      d.onclick = () => abrirPdf(it.r);
    } else {
      d.className = 'msg';
      const g = it.g || { texto_original: it.p.texto, valor: it.p.valor, categoria: it.p.categoria, descricao: it.p.descricao, data_gasto: it.p.data, estado: it.p.estado, local: true };
      const t = document.createElement('div'); t.className = 't'; t.textContent = g.texto_original;
      const x = document.createElement('div'); x.className = 'd';
      if (g.local) { x.className += ' bruto'; x.textContent = 'Aguardando envio'; }
      else if (g.estado === 'pronto') x.textContent = `${R$(g.valor)} · ${g.categoria || 'Sem categoria'} · ${br(deIso(g.data_gasto))}`;
      else { x.className += ' bruto'; x.textContent = g.estado === 'erro' ? 'Erro' : 'Aguardando o Kiro arrumar'; }
      d.append(t, x);
    }
    chat.append(d);
  }
  if (colado) chat.scrollTop = chat.scrollHeight;
}

function mostrarLogin() {
  $('principal').hidden = true; $('login').hidden = false;
  const s = lerLS('sessao', {}); if (s.email) $('email').value = s.email;
}
function mostrarApp() {
  $('login').hidden = true; $('principal').hidden = false;
  desenhar(); $('chat').scrollTop = $('chat').scrollHeight;
  status('');
  enviarPend(); atualizarRemoto().catch(() => {});
}

$('entrar').onclick = async () => {
  $('loginErro').textContent = '';
  try { await login($('email').value, $('senha').value); $('senha').value = ''; mostrarApp(); }
  catch (e) { $('loginErro').textContent = e instanceof TypeError ? 'Sem internet.' : e.message; }
};
$('btnSair').onclick = () => {
  if (pend.length && !confirm('Há gastos ainda não enviados. Sair mesmo assim?')) return;
  localStorage.removeItem('sessao'); access = ''; mostrarLogin();
};
$('form').onsubmit = e => {
  e.preventDefault();
  const texto = $('texto').value.trim();
  if (!texto) return;
  // Tudo vai "bruto": o Kiro le a frase e arruma valor, categoria e data.
  const hoje = new Date();
  pend.push({ client_id: uuid(), texto, valor: null, categoria: '', descricao: '', data: iso(hoje), estado: 'bruto', ts: Date.now() });
  gravarLS('pend', pend);
  $('texto').value = '';
  desenhar(); $('chat').scrollTop = $('chat').scrollHeight;
  enviarPend();
};

// ---------- relatorios ----------
function periodo(tipo) {
  const h = new Date(); h.setHours(0, 0, 0, 0);
  if (tipo === 'diario') return { ini: h, fim: h, titulo: `Relatório diário - ${br(h)}` };
  if (tipo === 'semanal') {
    const ini = new Date(h); ini.setDate(h.getDate() - ((h.getDay() + 6) % 7));
    const fim = new Date(ini); fim.setDate(ini.getDate() + 6);
    return { ini, fim, titulo: `Relatório semanal - ${br(ini)} a ${br(fim)}` };
  }
  if (tipo === 'mensal') return { ini: new Date(h.getFullYear(), h.getMonth(), 1), fim: new Date(h.getFullYear(), h.getMonth() + 1, 0), titulo: `Relatório mensal - ${MESES[h.getMonth()]}/${h.getFullYear()}` };
  return { ini: new Date(h.getFullYear(), 0, 1), fim: new Date(h.getFullYear(), 11, 31), titulo: `Relatório anual - ${h.getFullYear()}` };
}

const soma = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
function agrupar(itens, chave) {
  const m = new Map();
  for (const it of itens) { const k = chave(it); if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
  return [...m.entries()];
}
const nomeItem = i => i.descricao || i.categoria || 'Gasto';

// Linhas: {l: texto, r: valor a direita, b: negrito, i: recuo}
function montar(tipo, ini, fim, itens) {
  const L = [];
  const total = soma(itens, i => i.valor);
  const dias = Math.round((fim - ini) / 864e5) + 1;
  if (!itens.length) { L.push({ l: 'Nenhum gasto pronto neste período.' }); L.push({ l: 'Total geral', r: R$(0), b: true }); return L; }

  L.push({ l: 'Resumo', b: true });
  L.push({ l: 'Total gasto', r: R$(total) });
  L.push({ l: 'Quantidade de gastos', r: String(itens.length) });
  L.push({ l: 'Média por gasto', r: R$(total / itens.length) });
  if (tipo !== 'diario') L.push({ l: 'Média por dia', r: R$(total / dias) });
  const mx = itens.reduce((a, b) => b.valor > a.valor ? b : a);
  L.push({ l: `Maior gasto: ${nomeItem(mx)} (${br(deIso(mx.data))})`, r: R$(mx.valor) });
  L.push({});

  if (tipo === 'diario') {
    L.push({ l: 'Gastos do dia', b: true });
    for (const i of itens) L.push({ l: `${nomeItem(i)} - ${i.categoria || 'Sem categoria'}`, r: R$(i.valor), i: 1 });
  } else if (tipo === 'semanal') {
    L.push({ l: 'Gastos por dia', b: true });
    for (const [d, g] of agrupar(itens, i => i.data)) {
      const dt = deIso(d);
      L.push({ l: `${DIAS[dt.getDay()]} ${br(dt)}`, r: R$(soma(g, i => i.valor)), b: true });
      for (const i of g) L.push({ l: `${nomeItem(i)} - ${i.categoria || 'Sem categoria'}`, r: R$(i.valor), i: 1 });
    }
  } else if (tipo === 'mensal') {
    L.push({ l: 'Total por dia', b: true });
    for (const [d, g] of agrupar(itens, i => i.data)) {
      const dt = deIso(d);
      L.push({ l: `${DIAS[dt.getDay()]} ${br(dt)}`, r: R$(soma(g, i => i.valor)), i: 1 });
    }
  } else {
    L.push({ l: 'Total por mês', b: true });
    for (const [m, g] of agrupar(itens, i => i.data.slice(0, 7))) {
      L.push({ l: `${MESES[+m.slice(5) - 1]}/${m.slice(0, 4)}`, r: R$(soma(g, i => i.valor)), i: 1 });
    }
  }
  L.push({});
  L.push({ l: 'Total por categoria', b: true });
  const cats = agrupar(itens, i => i.categoria || 'Sem categoria').map(([c, g]) => [c, soma(g, i => i.valor)]).sort((a, b) => b[1] - a[1]);
  for (const [c, v] of cats) L.push({ l: `${c} (${(v / total * 100).toFixed(1).replace('.', ',')}%)`, r: R$(v), i: 1 });
  L.push({});
  L.push({ l: 'Total geral', r: R$(total), b: true });
  return L;
}

function gerarPdf(rel) {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const M = 15, W = 210, H = 297, LH = 6;
  let y = M + 6;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(15); doc.text(rel.title, M, y); y += 10;
  doc.setFontSize(10);
  for (const ln of rel.lines) {
    if (y > H - M) { doc.addPage(); y = M + 6; }
    if (ln.l || ln.r) {
      doc.setFont('helvetica', ln.b ? 'bold' : 'normal');
      const x = M + (ln.i ? 5 : 0);
      const texto = doc.splitTextToSize(ln.l || '', W - 2 * M - (ln.i ? 5 : 0) - 32)[0] || '';
      doc.text(texto, x, y);
      if (ln.r) doc.text(ln.r, W - M, y, { align: 'right' });
    }
    y += LH;
  }
  return doc;
}

async function abrirPdf(rel) {
  const doc = gerarPdf(rel);
  const nome = `Relatorio_${rel.tipo}_${rel.ts ? iso(new Date(rel.ts)) : ''}.pdf`;
  const blob = doc.output('blob');
  const file = new File([blob], nome, { type: 'application/pdf' });
  try {
    if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], title: rel.title }); return; }
  } catch (e) { if (e.name === 'AbortError') return; }
  window.open(URL.createObjectURL(blob), '_blank');
}

$('btnRel').onclick = () => { $('menuRel').hidden = false; };
$('fecharRel').onclick = () => { $('menuRel').hidden = true; };
$('menuRel').addEventListener('click', async e => {
  const tipo = e.target.dataset?.tipo;
  if (!tipo) return;
  $('menuRel').hidden = true;
  const { ini, fim, titulo } = periodo(tipo);
  status('Gerando relatório...');
  try {
    const itens = [];
    for (let off = 0; ; off += 1000) {
      const r = await api(`/rest/v1/gastos?estado=eq.pronto&data_gasto=gte.${iso(ini)}&data_gasto=lte.${iso(fim)}&select=data_gasto,categoria,descricao,valor&order=data_gasto,criado_em&limit=1000&offset=${off}`);
      if (!r.ok) throw new Error('Erro ' + r.status);
      const j = await r.json();
      itens.push(...j.map(x => ({ data: x.data_gasto, categoria: x.categoria || '', descricao: x.descricao || '', valor: Number(x.valor) || 0 })));
      if (j.length < 1000) break;
    }
    rels.push({ tipo, title: titulo, lines: montar(tipo, ini, fim, itens), ts: Date.now() });
    rels = rels.slice(-30); gravarLS('rels', rels);
    status(''); desenhar(); $('chat').scrollTop = $('chat').scrollHeight;
  } catch (err) {
    if (err.message === 'login') mostrarLogin();
    else status(err instanceof TypeError ? 'Sem internet para gerar o relatório' : err.message);
  }
});

// ---------- partida ----------
window.addEventListener('online', () => { status(''); enviarPend(); });
window.addEventListener('offline', () => status(''));
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('principal').hidden) { enviarPend(); atualizarRemoto().catch(() => {}); } });
setInterval(() => { if (!document.hidden && !$('principal').hidden) { enviarPend(); } }, 15000);

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
if (lerLS('sessao', null)?.refresh) mostrarApp(); else mostrarLogin();
