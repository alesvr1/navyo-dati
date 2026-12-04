// svezia-prezzi.js
// Due volte al giorno scarica da bensinpriser.nu l'elenco dei distributori
// della Svezia e salva dati/svezia.json, usato da Navyo per "vicino a me",
// lungo il percorso e i preferiti.
// Dal 17/11/2026 il file di bensinpriser.nu NON contiene più i prezzi, ma solo
// la "fascia di prezzo" di ogni carburante: 1 = economica, 2 = media, 3 = cara
// (0 = nessuna segnalazione recente). Navyo mostra la fascia e, toccando
// il simbolo dell'euro, apre la pagina del distributore con il prezzo esatto.
// Carburanti: benzina 95 e diesel. GPL e metano NON si prendono da qui.
// Se qualcosa non va (sito non raggiungibile, troppo pochi distributori)
// il file NON viene cambiato e il programma finisce con errore.

const fs = require('fs');
const path = require('path');

const URL_DATI = 'https://bensinpriser.nu/karta/data';
const FILE_DATI = path.join(process.cwd(), 'dati', 'svezia.json');
const MINIMO_STAZIONI = 2000;

const attesa = (ms) => new Promise(ok => setTimeout(ok, ms));

async function scarica() {
  for (let tentativo = 1; tentativo <= 3; tentativo++) {
    try {
      const res = await fetch(URL_DATI, { headers: { 'Accept': 'application/json', 'User-Agent': 'Navyo/1.0 (navyo-dati su GitHub)' }, signal: AbortSignal.timeout(60000) });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const dati = await res.json();
      // vecchio formato: un elenco; nuovo formato: { stations: [...], thresholds: {...} }
      const elenco = Array.isArray(dati) ? dati : dati && dati.stations;
      if (!Array.isArray(elenco)) throw new Error('nel file non trovo l\'elenco dei distributori (campi: ' + Object.keys(dati || {}).join(', ') + ')');
      return { elenco, soglie: dati.thresholds || null };
    } catch (err) {
      console.log('   tentativo ' + tentativo + '/3 non riuscito: ' + err.message);
      await attesa(5000 * tentativo);
    }
  }
  throw new Error('bensinpriser.nu non raggiungibile');
}

// "STORGATAN 1" -> "Storgatan 1"
const maiuscole = (t) => String(t || '').replace(/\s+/g, ' ').trim().toLowerCase()
  .replace(/(^|[\s\-(/.,])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());

// fascia di prezzo: tiene solo 1, 2 o 3
const fascia = (v) => {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 ? n : null;
};

async function main() {
  const { elenco: grezzi, soglie } = await scarica();
  console.log('Distributori nel file di bensinpriser.nu: ' + grezzi.length);
  if (soglie) console.log('Soglie delle fasce: ' + JSON.stringify(soglie));
  if (grezzi[0]) console.log('Esempio: ' + JSON.stringify(grezzi[0]).slice(0, 600));

  const visti = new Set();
  const elenco = [];
  for (const s of grezzi) {
    if (!s || typeof s !== 'object' || visti.has(s.id)) continue;
    visti.add(s.id);
    const lat = Number(s.lat), lng = Number(s.lng);
    if (!(lat > 55.3 && lat < 69.1 && lng > 11 && lng < 24.2)) continue;
    const marca = String(s.company || '').trim();
    const nome = marca && marca.toLowerCase() !== 'övriga' ? marca : 'Bensinstation';
    const indirizzo = [maiuscole(s.address), maiuscole(s.commune)].filter(Boolean).join(', ');
    const fasce = s.tiers || {};
    elenco.push([nome, indirizzo, Math.round(lat * 1e6) / 1e6, Math.round(lng * 1e6) / 1e6, fascia(fasce.price95), fascia(fasce.priceDiesel), typeof s.link === 'string' && s.link.startsWith('/') ? s.link : null]);
  }
  const conta = (i) => elenco.filter(r => r[i] != null).length;
  console.log('Distributori salvati: ' + elenco.length + ' – con fascia: benzina ' + conta(4) + ', diesel ' + conta(5) + ' – con collegamento: ' + conta(6));

  if (elenco.length < MINIMO_STAZIONI) {
    console.log('ERRORE: troppo pochi distributori, il file NON viene cambiato.');
    process.exit(1);
  }
  fs.writeFileSync(FILE_DATI, JSON.stringify({ s: elenco }), 'utf8');
  console.log('Salvato: dati/svezia.json');
}

main().catch(err => { console.log('ERRORE: ' + err.message); process.exit(1); });
