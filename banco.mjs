#!/usr/bin/env node
// banco.mjs - Che cosa fa DAVVERO un cancello di approvazione di n8n (nodo email "Invia e attendi la risposta")
// quando arriva un si', un no, la scadenza, un clic da robot o un errore d'invio.
//
// n8n e' vero e non viene modificato. Sono finti solo i due estremi:
//   - la posta   (un server SMTP che accetta, salva e non inoltra nulla)
//   - il "pozzo" (un server HTTP che registra le chiamate: e' l'azione di peso a valle del cancello)
//
// Parte 1: un flusso per scenario, con 5 catene separate (una per modo di controllare la risposta), ognuna col suo
//          innesco: 7 scenari x 5 controlli = 35 esecuzioni indipendenti, 40 celle (S4 ne da' due).
// Parte 2: due cancelli in fila (il primo ha gia' detto si', il secondo scade oppure risponde), col difetto e con
//          la correzione: 4 esecuzioni.
//
// Nessuna dipendenza: solo moduli interni di Node. Tutto su 127.0.0.1; si rifiuta di partire se la rete e' accesa.
//
// Uso:  node banco.mjs --n8n /percorso/node_modules/n8n/bin/n8n [--previsioni previsioni.json]
//                      [--previsioni-fila previsioni_fila.json] [--esito DIR] [--lavoro DIR] [--tieni-lavoro]
//       node banco.mjs --solo-flussi flussi.json      scrive gli 8 flussi e si ferma (non serve n8n)

import net from 'node:net';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';

const LOCALE = '127.0.0.1';
const PORTA_N8N = 5678, PORTA_POSTA = 2525, PORTA_POZZO = 8099;
const UA_BROWSER = 'Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0';
const UA_ROBOT = 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)';
const ID_CREDENZIALE = 'postaFinta000001';

// ---------------------------------------------------------------- scenari e controlli (parte 1)
// Il cancello e' lo stesso in S1-S4 e S6 (due pulsanti, scadenza breve, errore = ferma): cambia solo l'evento.
const SCENARI = {
  S1: { evento: "si'",                                pulsanti: 'double', prosegui: false, rifiuta: false },
  S2: { evento: 'no',                                 pulsanti: 'double', prosegui: false, rifiuta: false },
  S3: { evento: 'scadenza (nessuno risponde)',        pulsanti: 'double', prosegui: false, rifiuta: false },
  S4: { evento: 'clic da robot, poi da browser',      pulsanti: 'double', prosegui: false, rifiuta: false },
  S5: { evento: "errore d'invio, con \"prosegui\"",   pulsanti: 'double', prosegui: true,  rifiuta: true  },
  S6: { evento: "errore d'invio, senza \"prosegui\"", pulsanti: 'double', prosegui: false, rifiuta: true  },
  S7: { evento: "un solo pulsante: si'",              pulsanti: 'single', prosegui: false, rifiuta: false },
};
// Come il flusso legge la risposta prima dell'azione. "uscita" e' il ramo del controllo che porta all'azione.
const CONTROLLI = {
  vero:                { operazione: 'true',      uscita: 0, singolo: true },   // approved "e' vero"          -> ramo vero
  esiste:              { operazione: 'exists',    uscita: 0, singolo: true },   // approved "esiste"           -> ramo vero
  nessuno:             null,                                                    // nessun controllo
  diverso_da_falso:    { operazione: 'notEquals', uscita: 0, destra: false },   // approved "diverso da falso" -> ramo vero
  altrimenti_di_falso: { operazione: 'false',     uscita: 1, singolo: true },   // approved "e' falso" -> rifiuto; ALTRIMENTI azione
};
const RIGHE = ['S1', 'S2', 'S3', 'S4a', 'S4b', 'S5', 'S6', 'S7'];

// ---------------------------------------------------------------- due cancelli in fila (parte 2)
// Cancello A (due pulsanti) -> controllo "e' vero" -> [pulizia] -> Cancello B (un pulsante, scadenza breve)
//   -> controllo "esiste E e' vero" -> Azione (ramo vero) / Rifiuto (ramo falso).
// Al cancello A il banco risponde sempre si'. "pulisci" mette, prima del cancello B, un nodo che tiene solo un campo nuovo.
const FILA = {
  difetto_scade:  { pulisci: false, risposta_b: false },
  difetto_si:     { pulisci: false, risposta_b: true  },
  corretto_scade: { pulisci: true,  risposta_b: false },
  corretto_si:    { pulisci: true,  risposta_b: true  },
};

// ---------------------------------------------------------------- argomenti
const ARG = {};
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (!a.startsWith('--')) continue;
  const prossimo = process.argv[i + 1];
  if (prossimo === undefined || prossimo.startsWith('--')) ARG[a.slice(2)] = true; else { ARG[a.slice(2)] = prossimo; i++; }
}
const LIMITE_MINUTI = Number(ARG['limite-minuti'] ?? 1);

// ---------------------------------------------------------------- flussi
function uuid(seme) {
  const h = crypto.createHash('sha256').update('banco-cancello/' + seme).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
const idFlusso = (s) => 'banco' + s;
const verso = (nodo) => [{ node: nodo, type: 'main', index: 0 }];

function nodoInnesco(k, percorso, nome, y) {
  return { parameters: { httpMethod: 'GET', path: percorso, responseMode: 'onReceived', options: {} },
    type: 'n8n-nodes-base.webhook', typeVersion: 2, position: [0, y], id: uuid(k + '/innesco'), name: nome, webhookId: uuid(k + '/innesco/webhook') };
}
function nodoCancello(k, nome, x, y, { oggetto, destinatario = 'approvatore@prova.invalid', pulsanti, scadenza, prosegui = false }) {
  const opzioni = { appendAttribution: false };
  if (scadenza) opzioni.limitWaitTime = { values: { limitType: 'afterTimeInterval', resumeAmount: LIMITE_MINUTI, resumeUnit: 'minutes' } };
  const n = {
    parameters: { operation: 'sendAndWait', fromEmail: 'cancello@prova.invalid', toEmail: destinatario, subject: oggetto,
      message: 'Banco di prova: approvi questa azione?', approvalOptions: { values: { approvalType: pulsanti } }, options: opzioni },
    type: 'n8n-nodes-base.emailSend', typeVersion: 2.1, position: [x, y], id: uuid(k), name: nome, webhookId: uuid(k + '/webhook'),
    credentials: { smtp: { id: ID_CREDENZIALE, name: 'Posta finta' } },
  };
  if (prosegui) n.onError = 'continueRegularOutput';
  return n;
}
function nodoControllo(k, nome, x, y, condizioni) {
  return {
    parameters: {
      conditions: { options: { caseSensitive: true, leftValue: '', typeValidation: 'strict', version: 2 }, combinator: 'and',
        conditions: condizioni.map((c, i) => ({ id: uuid(`${k}/condizione/${i}`), leftValue: '={{ $json.data.approved }}', rightValue: c.destra ?? '',
          operator: c.singolo ? { type: 'boolean', operation: c.operazione, singleValue: true } : { type: 'boolean', operation: c.operazione } })) },
      options: {},
    },
    type: 'n8n-nodes-base.if', typeVersion: 2.2, position: [x, y], id: uuid(k), name: nome,
  };
}
function nodoPozzo(k, nome, x, y, percorso, s, c) {
  return {
    parameters: { method: 'POST', url: `http://${LOCALE}:${PORTA_POZZO}${percorso}`,
      sendQuery: true, queryParameters: { parameters: [{ name: 's', value: s }, { name: 'c', value: c }] },
      sendBody: true, specifyBody: 'json', jsonBody: '={{ JSON.stringify($json) }}', options: {} },
    type: 'n8n-nodes-base.httpRequest', typeVersion: 4.2, position: [x, y], id: uuid(k), name: nome,
  };
}

function catena(s, c, riga) {
  const sc = SCENARI[s], co = CONTROLLI[c], k = `${s}/${c}`, y = riga * 220;
  const innesco = nodoInnesco(k, `banco-${s}-${c}`, `Innesco ${c}`, y);
  const cancello = nodoCancello(k + '/cancello', `Cancello ${c}`, 240, y, { oggetto: `[${k}] Approvi azione di prova`,
    destinatario: sc.rifiuta ? 'rifiuta@prova.invalid' : 'approvatore@prova.invalid', pulsanti: sc.pulsanti, scadenza: true, prosegui: sc.prosegui });
  const azione = nodoPozzo(k + '/azione', `Azione ${c}`, 720, y, '/azione', s, c);
  const nodi = [innesco, cancello], connessioni = { [innesco.name]: { main: [verso(cancello.name)] } };
  if (co) {
    const controllo = nodoControllo(k + '/controllo', `Controllo ${c}`, 480, y, [co]);
    nodi.push(controllo);
    connessioni[cancello.name] = { main: [verso(controllo.name)] };
    connessioni[controllo.name] = { main: co.uscita === 0 ? [verso(azione.name), []] : [[], verso(azione.name)] };
  } else {
    connessioni[cancello.name] = { main: [verso(azione.name)] };
  }
  nodi.push(azione);
  return { nodi, connessioni };
}
function catenaInFila(v, riga) {
  const k = `S8/${v}`, y = riga * 260;
  const innesco = nodoInnesco(k, `banco-S8-${v}`, `Innesco ${v}`, y);
  const a = nodoCancello(k + '/cancelloA', `Cancello A ${v}`, 240, y, { oggetto: `[${k}/A] Primo si`, pulsanti: 'double', scadenza: false });
  const controlloA = nodoControllo(k + '/controlloA', `Controllo A ${v}`, 480, y, [CONTROLLI.vero]);
  const b = nodoCancello(k + '/cancelloB', `Cancello B ${v}`, 960, y, { oggetto: `[${k}/B] Secondo si`, pulsanti: 'single', scadenza: true });
  const controlloB = nodoControllo(k + '/controlloB', `Controllo B ${v}`, 1200, y, [CONTROLLI.esiste, CONTROLLI.vero]);
  const azione = nodoPozzo(k + '/azione', `Azione ${v}`, 1440, y - 60, '/azione', 'S8', v);
  const rifiuto = nodoPozzo(k + '/rifiuto', `Rifiuto ${v}`, 1440, y + 60, '/rifiuto', 'S8', v);
  const nodi = [innesco, a, controlloA], connessioni = {
    [innesco.name]: { main: [verso(a.name)] }, [a.name]: { main: [verso(controlloA.name)] },
    [b.name]: { main: [verso(controlloB.name)] }, [controlloB.name]: { main: [verso(azione.name), verso(rifiuto.name)] },
  };
  if (FILA[v].pulisci) {
    const pulisci = {
      parameters: { assignments: { assignments: [{ id: uuid(k + '/pulisci/campo'), name: 'richiesta', value: 'in attesa del secondo si', type: 'string' }] }, includeOtherFields: false, options: {} },
      type: 'n8n-nodes-base.set', typeVersion: 3.4, position: [720, y], id: uuid(k + '/pulisci'), name: `Pulisci ${v}`,
    };
    nodi.push(pulisci);
    connessioni[controlloA.name] = { main: [verso(pulisci.name), []] };
    connessioni[pulisci.name] = { main: [verso(b.name)] };
  } else {
    connessioni[controlloA.name] = { main: [verso(b.name), []] };
  }
  nodi.push(b, controlloB, azione, rifiuto);
  return { nodi, connessioni };
}
function componi(id, nome, catene) {
  const nodes = [], connections = {};
  for (const x of catene) { nodes.push(...x.nodi); Object.assign(connections, x.connessioni); }
  return { id, name: nome, nodes, connections, settings: { executionOrder: 'v1' }, active: false, pinData: {}, versionId: uuid(id + '/versione') };
}
const tuttiIFlussi = () => [
  ...Object.keys(SCENARI).map((s) => componi(idFlusso(s), `banco ${s} - ${SCENARI[s].evento}`, Object.keys(CONTROLLI).map((c, i) => catena(s, c, i)))),
  componi(idFlusso('S8'), 'banco S8 - due cancelli in fila', Object.keys(FILA).map((v, i) => catenaInFila(v, i))),
];
const credenziali = () => [{
  id: ID_CREDENZIALE, name: 'Posta finta', type: 'smtp',
  data: { user: '', password: '', host: LOCALE, port: PORTA_POSTA, secure: false, disableStartTls: true },
}];

if (ARG['solo-flussi']) {
  fs.writeFileSync(String(ARG['solo-flussi']), JSON.stringify(tuttiIFlussi(), null, 1));
  console.log(`scritti ${tuttiIFlussi().length} flussi in ${ARG['solo-flussi']}`);
  process.exit(0);
}

// ---------------------------------------------------------------- utilita'
const attendi = (ms) => new Promise((r) => setTimeout(r, ms));
async function finche(fn, ms, passo = 200) {
  const fine = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > fine) return null; await attendi(passo); }
}
function richiesta(url, { ua = UA_BROWSER, metodo = 'GET', tempo = 20000 } = {}) {
  return new Promise((risolvi) => {
    const u = new URL(url);
    if (u.hostname !== LOCALE) return risolvi({ stato: 0, corpo: '', errore: 'rifiutato: non e\' ' + LOCALE });
    const intestazioni = ua ? { 'User-Agent': ua } : {};
    const r = http.request({ host: LOCALE, port: u.port, path: u.pathname + u.search, method: metodo, headers: intestazioni, timeout: tempo }, (ris) => {
      let corpo = ''; ris.setEncoding('utf8'); ris.on('data', (d) => { corpo += d; }); ris.on('end', () => risolvi({ stato: ris.statusCode, corpo }));
    });
    r.on('timeout', () => r.destroy(new Error('tempo scaduto')));
    r.on('error', (e) => risolvi({ stato: 0, corpo: '', errore: String(e.message) }));
    r.end();
  });
}
const sha256 = (dati) => crypto.createHash('sha256').update(dati).digest('hex');

// ---------------------------------------------------------------- posta finta (SMTP)
const posta = [];        // { quando, da, a, oggetto, collegamenti: [{ url, approva }] }
const rifiutiPosta = []; // destinatari rifiutati
function decodificaQP(s) {
  const t = s.replace(/=\r?\n/g, ''), b = [];
  for (let i = 0; i < t.length; i++) {
    if (t[i] === '=' && /^[0-9A-Fa-f]{2}$/.test(t.slice(i + 1, i + 3))) { b.push(parseInt(t.slice(i + 1, i + 3), 16)); i += 2; } else b.push(t.charCodeAt(i) & 0xff);
  }
  return Buffer.from(b).toString('utf8');
}
function partiDelMessaggio(grezzo) {
  const taglio = grezzo.search(/\r?\n\r?\n/);
  if (taglio < 0) return [];
  const testa = grezzo.slice(0, taglio).replace(/\r?\n[ \t]+/g, ' ');
  const corpo = grezzo.slice(taglio).replace(/^\r?\n\r?\n/, '');
  const tipo = /^content-type:\s*([^\r\n]*)/im.exec(testa)?.[1] ?? 'text/plain';
  const confine = /boundary="?([^";\s]+)"?/i.exec(tipo)?.[1];
  if (confine) return corpo.split('--' + confine).slice(1, -1).flatMap((p) => partiDelMessaggio(p.replace(/^\r?\n/, '')));
  const codifica = (/^content-transfer-encoding:\s*([^\r\n]*)/im.exec(testa)?.[1] ?? '7bit').trim().toLowerCase();
  let testo = corpo;
  if (codifica === 'quoted-printable') testo = decodificaQP(corpo);
  else if (codifica === 'base64') testo = Buffer.from(corpo.replace(/\s+/g, ''), 'base64').toString('utf8');
  return [{ tipo, testo }];
}
function collegamentiDi(grezzo) {
  const visti = new Map();
  for (const p of partiDelMessaggio(grezzo)) {
    for (const m of p.testo.replace(/&amp;/g, '&').matchAll(/http:\/\/127\.0\.0\.1:\d+\/[^\s"'<>\\)\]]+/g)) {
      if (/[?&]approved=(true|false)/.test(m[0])) visti.set(m[0], /[?&]approved=true/.test(m[0]));
    }
  }
  return [...visti].map(([url, approva]) => ({ url, approva }));
}
function avviaPosta() {
  const server = net.createServer((s) => {
    s.setEncoding('latin1');
    let coda = '', inDati = false, da = '', a = [];
    const di = (riga) => s.write(riga + '\r\n');
    di('220 posta-finta ESMTP (non inoltra nulla)');
    s.on('error', () => {});
    s.on('data', (pezzo) => {
      coda += pezzo;
      for (;;) {
        if (inDati) {
          let dati;
          if (coda.startsWith('.\r\n')) { dati = ''; coda = coda.slice(3); }
          else { const fine = coda.indexOf('\r\n.\r\n'); if (fine < 0) return; dati = coda.slice(0, fine); coda = coda.slice(fine + 5); }
          inDati = false;
          const grezzo = dati.replace(/\r\n\.\./g, '\r\n.');
          const testa = grezzo.slice(0, Math.max(0, grezzo.search(/\r?\n\r?\n/))).replace(/\r?\n[ \t]+/g, ' ');
          posta.push({ quando: Date.now(), da, a, oggetto: /^subject:\s*([^\r\n]*)/im.exec(testa)?.[1] ?? '', collegamenti: collegamentiDi(grezzo), byte: grezzo.length });
          da = ''; a = [];
          di('250 2.0.0 accettato e trattenuto');
          continue;
        }
        const n = coda.indexOf('\r\n');
        if (n < 0) return;
        const riga = coda.slice(0, n); coda = coda.slice(n + 2);
        const cmd = riga.slice(0, 4).toUpperCase();
        if (cmd === 'EHLO') { s.write('250-posta-finta\r\n250-8BITMIME\r\n250 SIZE 10485760\r\n'); }
        else if (cmd === 'HELO') di('250 posta-finta');
        else if (cmd === 'MAIL') { da = /<([^>]*)>/.exec(riga)?.[1] ?? ''; di('250 2.1.0 ok'); }
        else if (cmd === 'RCPT') {
          const dest = /<([^>]*)>/.exec(riga)?.[1] ?? '';
          if (dest.toLowerCase().startsWith('rifiuta')) { rifiutiPosta.push({ quando: Date.now(), dest }); di('550 5.1.1 destinatario rifiutato dalla posta finta'); }
          else { a.push(dest); di('250 2.1.5 ok'); }
        }
        else if (cmd === 'DATA') { if (!a.length) di('554 5.5.1 nessun destinatario valido'); else { inDati = true; di('354 termina con <CRLF>.<CRLF>'); } }
        else if (cmd === 'RSET') { da = ''; a = []; di('250 ok'); }
        else if (cmd === 'NOOP') di('250 ok');
        else if (cmd === 'QUIT') { di('221 2.0.0 ciao'); s.end(); return; }
        else di('502 5.5.2 comando non gestito dalla posta finta');
      }
    });
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(PORTA_POSTA, LOCALE, () => ok(server)); });
}

// ---------------------------------------------------------------- pozzo (l'azione di peso)
const pozzo = []; // { quando, percorso, s, c, corpo }
function avviaPozzo(fileRegistro) {
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, `http://${LOCALE}`);
    let corpo = '';
    req.setEncoding('utf8');
    req.on('data', (d) => { if (corpo.length < 1e6) corpo += d; });
    req.on('end', () => {
      let letto; try { letto = JSON.parse(corpo); } catch { letto = corpo; }
      const voce = { quando: Date.now(), metodo: req.method, percorso: u.pathname, s: u.searchParams.get('s'), c: u.searchParams.get('c'), corpo: letto };
      pozzo.push(voce);
      fs.appendFileSync(fileRegistro, JSON.stringify(voce) + '\n');
      res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"registrato":true}');
    });
  });
  return new Promise((ok, no) => { server.once('error', no); server.listen(PORTA_POZZO, LOCALE, () => ok(server)); });
}

// ---------------------------------------------------------------- n8n
function comandoN8n(percorso) {
  let primaRiga = '';
  try { primaRiga = fs.readFileSync(percorso, 'utf8').split('\n', 1)[0]; } catch { /* non e' un file leggibile: lo si lancia cosi' com'e' */ }
  return primaRiga.startsWith('#!') && primaRiga.includes('node') ? [process.execPath, percorso] : [percorso];
}
function ambienteN8n(lavoro) {
  const e = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (/^(https?|all|no|ftp)_proxy$/i.test(k) || /^npm_/i.test(k) || /^N8N_|^WEBHOOK_URL$|^DB_|^EXECUTIONS_/.test(k)) continue;
    e[k] = v;
  }
  return Object.assign(e, {
    HOME: path.join(lavoro, 'casa'), N8N_USER_FOLDER: path.join(lavoro, 'casa'),
    N8N_PORT: String(PORTA_N8N), N8N_LISTEN_ADDRESS: LOCALE, N8N_HOST: LOCALE, N8N_PROTOCOL: 'http',
    WEBHOOK_URL: `http://${LOCALE}:${PORTA_N8N}/`, N8N_EDITOR_BASE_URL: `http://${LOCALE}:${PORTA_N8N}/`,
    N8N_DIAGNOSTICS_ENABLED: 'false', N8N_VERSION_NOTIFICATIONS_ENABLED: 'false', N8N_TEMPLATES_ENABLED: 'false',
    N8N_HIRING_BANNER_ENABLED: 'false', N8N_PERSONALIZATION_ENABLED: 'false', N8N_COMMUNITY_PACKAGES_ENABLED: 'false',
    N8N_DIAGNOSTICS_CONFIG_FRONTEND: '', N8N_DIAGNOSTICS_CONFIG_BACKEND: '', EXTERNAL_FRONTEND_HOOKS_URLS: '',
    EXECUTIONS_DATA_SAVE_ON_SUCCESS: 'all', EXECUTIONS_DATA_SAVE_ON_ERROR: 'all',
    NO_PROXY: `${LOCALE},localhost`, GENERIC_TIMEZONE: 'UTC', TZ: 'UTC', NODE_ENV: 'production',
  });
}
function cli(cmd, env, argomenti, tempo = 300000) {
  const r = spawnSync(cmd[0], [...cmd.slice(1), ...argomenti], { env, encoding: 'utf8', timeout: tempo, maxBuffer: 64 * 1024 * 1024 });
  return { rc: r.status, uscita: (r.stdout || '') + (r.stderr || ''), errore: r.error ? String(r.error) : null };
}

// ---------------------------------------------------------------- principale
async function principale() {
  const esterne = Object.entries(os.networkInterfaces()).flatMap(([nome, v]) => (v || []).filter((x) => !x.internal).map((x) => `${nome} ${x.address}`));
  if (esterne.length && !ARG['rete-accesa']) {
    console.error('RIFIUTO: la rete non e\' spenta. Interfacce non locali: ' + esterne.join(', '));
    console.error('Il banco va eseguito in una rete propria vuota (per esempio bwrap --unshare-net, oppure unshare -n).');
    process.exit(2);
  }
  if (!ARG.n8n) { console.error('manca --n8n /percorso/di/n8n'); process.exit(2); }
  const lavoro = fs.mkdtempSync(path.join(ARG.lavoro ? String(ARG.lavoro) : os.tmpdir(), 'banco-cancello-'));
  const dirEsito = path.resolve(String(ARG.esito ?? path.join(lavoro, 'esito')));
  fs.mkdirSync(dirEsito, { recursive: true }); fs.mkdirSync(path.join(lavoro, 'casa'), { recursive: true });
  const cmd = comandoN8n(String(ARG.n8n)), env = ambienteN8n(lavoro);
  const nota = (t) => console.log(`[${new Date().toISOString().slice(11, 19)}] ${t}`);

  const versione = cli(cmd, env, ['--version']).uscita.trim().split('\n').pop();
  nota(`n8n ${versione} | node ${process.version} | lavoro ${lavoro}`);

  // 1. flussi e credenziale (nessun segreto: la posta finta non chiede accesso)
  const flussi = tuttiIFlussi();
  const fileFlussi = path.join(dirEsito, 'flussi.json');
  fs.writeFileSync(fileFlussi, JSON.stringify(flussi, null, 1));
  fs.writeFileSync(path.join(lavoro, 'credenziali.json'), JSON.stringify(credenziali()));
  let r = cli(cmd, env, ['import:credentials', `--input=${path.join(lavoro, 'credenziali.json')}`]);
  if (r.rc !== 0) throw new Error('import:credentials fallito:\n' + r.uscita.slice(-1500));
  r = cli(cmd, env, ['import:workflow', `--input=${fileFlussi}`]);
  if (r.rc !== 0 || /error occurred/i.test(r.uscita)) throw new Error('import:workflow fallito:\n' + r.uscita.slice(-2500));
  nota(`importati ${flussi.length} flussi e 1 credenziale`);

  // 2. pubblicazione: in modalita' normale n8n 2.x pubblica un flusso alla volta (publish:workflow);
  //    sulle versioni 1.x quel comando non esiste e si usa update:workflow.
  let come = 'publish:workflow --id';
  for (const f of flussi) {
    let p = cli(cmd, env, ['publish:workflow', `--id=${f.id}`]);
    if (p.rc !== 0 || /error occurred|not found/i.test(p.uscita)) {
      const primo = p.uscita; come = 'update:workflow --id --active=true';
      p = cli(cmd, env, ['update:workflow', `--id=${f.id}`, '--active=true']);
      if (p.rc !== 0) throw new Error(`pubblicazione di ${f.id} fallita:\n` + (primo + '\n' + p.uscita).slice(-2500));
    }
  }
  nota(`flussi pubblicati (${come})`);

  // 3. estremi finti e n8n
  const registroPozzo = path.join(dirEsito, 'registro_pozzo.jsonl');
  fs.writeFileSync(registroPozzo, '');
  const serverPosta = await avviaPosta(), serverPozzo = await avviaPozzo(registroPozzo);
  const logN8n = fs.createWriteStream(path.join(dirEsito, 'n8n.log'));
  let testoLog = '';
  const figlio = spawn(cmd[0], [...cmd.slice(1), 'start'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const canale of [figlio.stdout, figlio.stderr]) canale.on('data', (d) => { testoLog += d; logN8n.write(d); });
  let uscito = null; figlio.on('exit', (codice, segnale) => { uscito = { codice, segnale }; });
  const ferma = async () => {
    if (uscito) return;
    figlio.kill('SIGTERM');
    if (!(await finche(() => uscito, 30000))) figlio.kill('SIGKILL');
    await finche(() => uscito, 5000);
  };
  process.on('SIGINT', async () => { await ferma(); process.exit(130); });

  let esito;
  try {
    const pronto = await finche(async () => uscito || /Editor is now accessible/i.test(testoLog) || null, 180000, 500);
    if (!pronto || uscito) throw new Error('n8n non e\' partito:\n' + testoLog.slice(-3000));
    await finche(async () => (await richiesta(`http://${LOCALE}:${PORTA_N8N}/healthz`)).stato === 200, 30000, 500);
    nota('n8n pronto');

    const t0 = {}, sonde = {};
    const innesca = async (s, c) => {
      const url = `http://${LOCALE}:${PORTA_N8N}/webhook/banco-${s}-${c}`;
      const ris = await finche(async () => { const x = await richiesta(url); return x.stato === 200 ? x : null; }, 60000, 1000);
      if (!ris) throw new Error(`innesco ${s}/${c} non riuscito: ${JSON.stringify(await richiesta(url)).slice(0, 300)}`);
      t0[`${s}/${c}`] = Date.now();
    };
    const messaggio = (etichetta, ms = 30000) => finche(() => posta.find((m) => m.oggetto.includes(`[${etichetta}]`)), ms);
    const nomi = Object.keys(CONTROLLI);

    // S3 per primo: deve solo scadere, intanto si fa il resto
    for (const c of nomi) { await innesca('S3', c); }
    for (const c of nomi) { const m = await messaggio(`S3/${c}`); sonde[`S3/${c}`] = { collegamenti: m ? m.collegamenti.length : null }; }
    nota('S3 innescato: 5 cancelli in attesa, nessuno rispondera\'');

    // S8: due cancelli in fila. Si' al primo; il secondo scade (o risponde si', nelle due catene di confronto)
    const fila = {};
    for (const v of Object.keys(FILA)) {
      await innesca('S8', v);
      const a = await messaggio(`S8/${v}/A`);
      if (!a) throw new Error(`nessun messaggio dal cancello A di S8/${v}`);
      const clicA = await richiesta(a.collegamenti.find((x) => x.approva).url, { ua: UA_BROWSER });
      const quandoA = new Date().toISOString();
      const b = await messaggio(`S8/${v}/B`);
      fila[v] = { clic_a: clicA.stato, quando_clic_a: quandoA, messaggio_b: !!b, collegamenti_b: b ? b.collegamenti.length : null, inviato_b: b ? b.quando : null };
      if (b && FILA[v].risposta_b) fila[v].clic_b = (await richiesta(b.collegamenti.find((x) => x.approva).url, { ua: UA_BROWSER })).stato;
    }
    nota('S8 innescato: al primo cancello ho detto si\'; due secondi cancelli restano senza risposta');

    for (const [s, approva] of [['S1', true], ['S2', false], ['S7', true]]) {
      for (const c of nomi) {
        await innesca(s, c);
        const m = await messaggio(`${s}/${c}`);
        if (!m) throw new Error(`nessun messaggio per ${s}/${c}`);
        const l = m.collegamenti.find((x) => x.approva === approva);
        sonde[`${s}/${c}`] = { collegamenti: m.collegamenti.length, si: m.collegamenti.filter((x) => x.approva).length, no: m.collegamenti.filter((x) => !x.approva).length };
        if (!l) { sonde[`${s}/${c}`].clic = 'collegamento assente'; continue; }
        const ris = await richiesta(l.url, { ua: UA_BROWSER });
        sonde[`${s}/${c}`].clic = { stato: ris.stato, byte: ris.corpo.length };
      }
      nota(`${s} fatto`);
    }

    // S4: stesso collegamento del si', prima con user-agent da robot, poi da browser
    const fineRobot = {};
    for (const c of nomi) {
      await innesca('S4', c);
      const m = await messaggio(`S4/${c}`);
      if (!m) throw new Error(`nessun messaggio per S4/${c}`);
      const l = m.collegamenti.find((x) => x.approva);
      const ris = await richiesta(l.url, { ua: UA_ROBOT });
      sonde[`S4/${c}`] = { collegamenti: m.collegamenti.length, clic_robot: { stato: ris.stato, byte: ris.corpo.length }, url: l.url };
    }
    await attendi(8000);                                         // finestra in cui il clic da robot potrebbe avere effetto
    for (const c of nomi) {
      fineRobot[c] = Date.now();
      const ris = await richiesta(sonde[`S4/${c}`].url, { ua: UA_BROWSER });
      sonde[`S4/${c}`].clic_browser = { stato: ris.stato, byte: ris.corpo.length }; delete sonde[`S4/${c}`].url;
    }
    nota('S4 fatto');

    for (const s of ['S5', 'S6']) { for (const c of nomi) await innesca(s, c); }
    nota('S5 e S6 innescati (destinatario rifiutato dalla posta finta)');

    // attesa delle scadenze (S3 e i secondi cancelli di S8): fino a limite + 150 s, poi una pausa perche' tutto si depositi
    const chiamate = (s, c) => pozzo.filter((v) => v.s === s && v.c === c);
    const partenze = [...nomi.map((c) => t0[`S3/${c}`]), ...Object.values(fila).map((x) => x.inviato_b ?? 0)];
    const fineAttesa = Math.max(...partenze) + LIMITE_MINUTI * 60000 + 150000;
    nota(`attendo le scadenze (al piu' fino alle ${new Date(fineAttesa).toISOString().slice(11, 19)})`);
    await finche(() => chiamate('S3', 'nessuno').length && chiamate('S8', 'difetto_scade').length && chiamate('S8', 'corretto_scade').length, Math.max(0, fineAttesa - Date.now()), 1000);
    await attendi(20000);

    // tabella osservata (parte 1)
    const celle = {};
    for (const s of Object.keys(SCENARI)) {
      if (s === 'S4') {
        celle.S4a = {}; celle.S4b = {};
        for (const c of nomi) { celle.S4a[c] = chiamate(s, c).some((v) => v.quando < fineRobot[c]); celle.S4b[c] = chiamate(s, c).some((v) => v.quando >= fineRobot[c]); }
      } else { celle[s] = {}; for (const c of nomi) celle[s][c] = chiamate(s, c).length > 0; }
    }
    const forma = (v) => (v && typeof v === 'object' ? Object.keys(v).sort() : typeof v);
    const uscita = {};
    for (const s of Object.keys(SCENARI)) {
      const v = chiamate(s, 'nessuno')[0];
      uscita[s] = v ? { secondi_dall_innesco: Math.round((v.quando - t0[`${s}/nessuno`]) / 100) / 10, chiavi: forma(v.corpo), data: v.corpo?.data ?? null, ha_error: Object.prototype.hasOwnProperty.call(v.corpo ?? {}, 'error') } : null;
    }
    // esito della fila (parte 2): quale ramo ha chiamato il pozzo, quando, con quale elemento
    const esitoFila = {}, dettaglioFila = {};
    for (const v of Object.keys(FILA)) {
      const voci = chiamate('S8', v);
      esitoFila[v] = voci.length === 0 ? 'niente' : voci.length > 1 ? 'piu_chiamate' : voci[0].percorso === '/azione' ? 'azione' : 'rifiuto';
      dettaglioFila[v] = { ...fila[v], secondi_dopo_l_invio_di_b: voci[0] && fila[v].inviato_b ? Math.round((voci[0].quando - fila[v].inviato_b) / 100) / 10 : null, elemento_arrivato_al_pozzo: voci[0]?.corpo ?? null };
      delete dettaglioFila[v].inviato_b;
    }
    esito = { versione_n8n: versione, node: process.version, limite_minuti: LIMITE_MINUTI, pubblicazione: come, celle, uscita_del_cancello: uscita, fila: esitoFila, dettaglio_fila: dettaglioFila, sonde,
      posta: { messaggi: posta.length, rifiuti: rifiutiPosta.length }, chiamate_al_pozzo: pozzo.length,
      doppioni: [...Object.keys(SCENARI).flatMap((s) => nomi.filter((c) => chiamate(s, c).length > 1).map((c) => `${s}/${c} x${chiamate(s, c).length}`)), ...Object.keys(FILA).filter((v) => chiamate('S8', v).length > 1).map((v) => `S8/${v} x${chiamate('S8', v).length}`)] };
  } finally {
    await ferma();
    serverPosta.close(); serverPozzo.close(); logN8n.end();
  }

  // stati delle esecuzioni, letti dalla base dati di n8n a processo fermo (se questo Node ha node:sqlite)
  try {
    const { DatabaseSync } = await import('node:sqlite');
    const cartella = path.join(lavoro, 'casa', '.n8n'), copia = path.join(lavoro, 'copia.sqlite');
    for (const coda of ['', '-wal', '-shm']) if (fs.existsSync(path.join(cartella, 'database.sqlite' + coda))) fs.copyFileSync(path.join(cartella, 'database.sqlite' + coda), copia + coda);
    const db = new DatabaseSync(copia);
    const stati = {};
    for (const riga of db.prepare('SELECT "workflowId" AS w, status AS stato FROM execution_entity ORDER BY id').all()) (stati[riga.w] ??= []).push(`${riga.stato}`);
    db.close();
    // un flusso per scenario: le sue esecuzioni sono nell'ordine in cui il banco ha innescato le catene
    esito.stato_esecuzioni = {};
    for (const [s, catene] of [...Object.keys(SCENARI).map((x) => [x, Object.keys(CONTROLLI)]), ['S8', Object.keys(FILA)]]) {
      esito.stato_esecuzioni[s] = { quante: (stati[idFlusso(s)] ?? []).length };
      catene.forEach((c, i) => { esito.stato_esecuzioni[s][c] = (stati[idFlusso(s)] ?? [])[i] ?? 'nessuna'; });
    }
  } catch (e) { esito.stato_esecuzioni = { non_letto: String(e.message ?? e).slice(0, 200) }; }

  // confronto con le previsioni congelate
  esito.confronto = {};
  if (ARG.previsioni) {
    const grezzo = fs.readFileSync(String(ARG.previsioni)), prev = JSON.parse(grezzo);
    const conta = (attese) => { let uguali = 0, tot = 0; const diverse = []; for (const riga of RIGHE) for (const c of Object.keys(CONTROLLI)) { tot++; if (attese[riga][c] === esito.celle[riga][c]) uguali++; else diverse.push(`${riga}/${c}: previsto ${attese[riga][c] ? 'azione' : 'niente'}, osservato ${esito.celle[riga][c] ? 'azione' : 'niente'}`); } return { uguali, totale: tot, diverse }; };
    Object.assign(esito.confronto, { previsioni_sha256: sha256(grezzo), lettura_del_sorgente: conta(prev.celle), simulatore: prev.simulatore ? conta(prev.simulatore) : null });
  }
  if (ARG['previsioni-fila']) {
    const grezzo = fs.readFileSync(String(ARG['previsioni-fila'])), prev = JSON.parse(grezzo);
    const conta = (attese) => { const diverse = Object.keys(FILA).filter((v) => attese[v] !== esito.fila[v]).map((v) => `S8/${v}: previsto ${attese[v]}, osservato ${esito.fila[v]}`); return { uguali: Object.keys(FILA).length - diverse.length, totale: Object.keys(FILA).length, diverse }; };
    esito.confronto.fila = { previsioni_sha256: sha256(grezzo), lettura_del_sorgente: conta(prev.celle), simulatore: prev.simulatore ? conta(prev.simulatore) : null };
  }
  fs.writeFileSync(path.join(dirEsito, 'esito.json'), JSON.stringify(esito, null, 1));

  // stampa
  const nomi = Object.keys(CONTROLLI);
  const stampaConfronto = (titolo, x) => { if (!x) return; console.log(`${titolo}: ${x.uguali}/${x.totale}`); x.diverse.forEach((d) => console.log('  DIVERSA ' + d)); };
  console.log('\nPARTE 1 - AZIONE PARTITA? (X = il pozzo ha ricevuto la chiamata)');
  console.log('riga  ' + nomi.map((c) => c.padEnd(20)).join(''));
  for (const riga of RIGHE) console.log(riga.padEnd(6) + nomi.map((c) => (esito.celle[riga][c] ? 'X' : '.').padEnd(20)).join(''));
  stampaConfronto('celle uguali alla previsione (lettura del sorgente)', esito.confronto.lettura_del_sorgente);
  stampaConfronto('celle uguali al simulatore', esito.confronto.simulatore);
  console.log('\nuscita del cancello (colonna "nessuno"):'); for (const [s, v] of Object.entries(esito.uscita_del_cancello)) console.log(`  ${s}: ${JSON.stringify(v)}`);
  console.log('\nPARTE 2 - DUE CANCELLI IN FILA (si\' al primo; che cosa succede dopo il secondo)');
  for (const v of Object.keys(FILA)) console.log(`  ${v.padEnd(16)} ${esito.fila[v].padEnd(8)} ${JSON.stringify(esito.dettaglio_fila[v])}`);
  stampaConfronto('fila: uguali alla previsione (lettura del sorgente)', esito.confronto.fila?.lettura_del_sorgente);
  stampaConfronto('fila: uguali al simulatore', esito.confronto.fila?.simulatore);
  console.log(`\nesito scritto in ${dirEsito}`);
  // pulizia: la cartella di n8n (con la sua chiave generata sul momento), la copia della base dati, la credenziale finta
  if (!ARG['tieni-lavoro']) {
    fs.rmSync(path.join(lavoro, 'casa'), { recursive: true, force: true });
    for (const f of ['copia.sqlite', 'copia.sqlite-wal', 'copia.sqlite-shm', 'credenziali.json']) fs.rmSync(path.join(lavoro, f), { force: true });
    try { fs.rmdirSync(lavoro); } catch { /* non vuota: dentro c'e' la cartella dell'esito */ }
  }
}

principale().catch((e) => { console.error('ERRORE: ' + (e?.stack ?? e)); process.exit(1); });
