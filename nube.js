// Guardar en el teléfono y hablar con el servidor (CONTRATO.md).
// Cada cambio entra primero a una cola en el teléfono y sale de ahí solo cuando el servidor lo confirma:
// sin internet, o con Gemini caído, no se pierde ni un gasto ni una foto.
const CAJON_EJEMPLO = 'finanzas.ejemplo', CAJON_REAL = 'finanzas.gastos', CAJON_CONEXION = 'finanzas.conexion', CAJON_AJUSTES = 'finanzas.ajustes', CAJON_AJUSTES_EJEMPLO = 'finanzas.ajustes-ejemplo';
const leerCajon = c => { try { return JSON.parse(localStorage.getItem(c)); } catch { return null; } };
const escribir = (c, v) => { try { localStorage.setItem(c, JSON.stringify(v)); return true; } catch { return false; } };

let conexion = leerCajon(CAJON_CONEXION);   // { url, clave } o null: gastos inventados

function cargarGastos() {
  const g = leerCajon(conexion ? CAJON_REAL : CAJON_EJEMPLO);
  return Array.isArray(g) ? g : conexion ? [] : gastosDeEjemplo(hoy());
}

function cargarAjustes() {
  const a = leerCajon(conexion ? CAJON_AJUSTES : CAJON_AJUSTES_EJEMPLO);
  return a ? limpiarAjustes(a) : conexion ? SIN_AJUSTES() : ajustesDeEjemplo(hoy());
}

// ---------- Cola (IndexedDB, porque las fotos no caben en localStorage) ----------
function conCola(modo, hacer) {
  return new Promise((bien, mal) => {
    const abrir = indexedDB.open('finanzas', 1);
    abrir.onupgradeneeded = () => abrir.result.createObjectStore('cola', { keyPath: 'n', autoIncrement: true });
    abrir.onerror = () => mal(abrir.error);
    abrir.onsuccess = () => {
      const t = abrir.result.transaction('cola', modo), pedido = hacer(t.objectStore('cola'));
      t.oncomplete = () => { abrir.result.close(); bien(pedido.result); };
      t.onerror = t.onabort = () => { abrir.result.close(); mal(t.error); };
    };
  });
}
const cola = () => conCola('readonly', s => s.getAll());   // ponytail: carga también las fotos; separar si se juntan más de unas 50
const sacar = n => conCola('readwrite', s => s.delete(n));

async function encolar(pedido) {
  if (!conexion) return true;
  try {
    for (const viejo of await cola()) if (viejo.error && idDe(viejo) === idDe(pedido)) await sacar(viejo.n);
    await conCola('readwrite', s => s.add(pedido));
  } catch { avisar('Este teléfono no dejó guardar el cambio. Libera espacio y vuelve a intentar.'); return false; }
  sincronizar();
  return true;
}
async function fotoEnCola(id) {
  if (!conexion) return '';
  const p = (await cola().catch(() => [])).find(x => x.accion === 'leer' && x.id === id);
  return p ? `data:${p.mime};base64,${p.imagen}` : '';
}

// ---------- Servidor ----------
async function pedir({ n, error, ...pedido }, c = conexion) {
  try {
    const r = await fetch(c.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ ...pedido, clave: c.clave }),
      signal: AbortSignal.timeout(pedido.accion === 'leer' ? 90000 : 30000) });
    const texto = await r.text();
    try { return JSON.parse(texto); } catch { return { ok: false, codigo: 'servidor', error: 'El servidor respondió algo que no entiendo.' }; }
  } catch { return { ok: false, codigo: 'red', error: 'No pude llegar al servidor. Revisa el internet y la dirección.' }; }
}

async function conectar(url, clave) {
  // La clave solo viaja a Google: una dirección mal pegada no puede llevársela a otra parte.
  if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return 'La dirección empieza por https://script.google.com y termina en /exec.';
  if (!clave) return 'Falta la clave.';
  const r = await pedir({ accion: 'listar' }, { url, clave });
  if (!r.ok) return r.error || 'No se pudo conectar.';
  if (!escribir(CAJON_CONEXION, { url, clave })) return 'Este navegador no deja guardar la conexión.';
  conexion = { url, clave };
  gastos = cargarGastos(); ajustes = cargarAjustes();
  await sincronizar();
  return '';
}

let enviando = false, otraVez = false, reintento;
async function sincronizar() {
  if (!conexion) return;
  if (enviando) { otraVez = true; return; }
  enviando = true;
  try { do { otraVez = false; await vuelta(); } while (otraVez); }
  catch { pintarConexion('Este teléfono no dejó leer lo guardado. Cierra la app y ábrela otra vez.'); }
  finally { enviando = false; }
}

async function vuelta() {
  clearTimeout(reintento);
  let falla = null;
  const saltar = new Set();   // si falla un gasto, sus cambios siguientes esperan; los de otros gastos no
  for (const p of await cola()) {
    const id = idDe(p);
    if (p.error || saltar.has(id)) continue;
    const r = await pedir(p);
    const despues = (await cola()).some(x => idDe(x) === id && x.n > p.n);
    if (r.ok) {
      await sacar(p.n);
      if (r.gasto && !despues) recibir(limpiar(r.gasto, hoy()), p.accion, r.aviso);
    } else if (r.codigo === 'datos') {   // repetirlo no sirve: se marca, y se borra si él ya mandó una corrección
      if (despues || p.accion === 'ajustar') await sacar(p.n); else await conCola('readwrite', s => s.put({ ...p, error: r.error }));
      avisar(r.error || 'El servidor no aceptó un gasto.');
    } else {
      falla = r; saltar.add(id);
      if (r.codigo !== 'servidor') break;   // sin internet o con la clave mala, nada más va a pasar
    }
  }
  if (!falla || falla.codigo === 'servidor') {
    const r = await pedir({ accion: 'listar' });
    if (r.ok) {
      const porEnviar = await cola();
      if (r.ajustes && !porEnviar.some(p => p.accion === 'ajustar')) cambiarAjustes(limpiarAjustes(r.ajustes));
      cambiarLista(fusionar(r.gastos.map(g => limpiar(g, hoy())), gastos, porEnviar));
      anotarFijos();   // solo con la lista al día: así no revive uno borrado desde otro aparato
    } else falla = r;
  }
  const quedan = await cola(), malos = quedan.filter(p => p.error).length, esperan = quedan.length - malos;
  if (falla?.codigo === 'clave') avisar('La clave de la app no sirve. Toca Cambiar conexión.');
  else if (falla) reintento = setTimeout(sincronizar, 60000);
  pintarConexion([malos && `${malos === 1 ? 'Un gasto no se pudo' : malos + ' gastos no se pudieron'} enviar: ábrelo y corrígelo.`,
    esperan && `${esperan === 1 ? 'Un cambio' : esperan + ' cambios'} por enviar. Sale solo.`,
    falla && falla.error].filter(Boolean).join(' ') || 'Todo guardado en tu Google.');
}

function recibir(g, accion, aviso) {
  cambiarLista([...gastos.filter(x => x.id !== g.id), g]);
  if (accion !== 'leer') return;
  if (editando?.id === g.id && $('#d-gasto').open) llenar(g, aviso);
  else avisar(aviso || (g.total ? `Leído: ${pesos(g.total)} en ${g.comercio}` : 'No se pudo leer el recibo. Quedó por completar.'));
}

addEventListener('online', sincronizar);
document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });

// Las fotos del iPhone pesan varios MB: 2.000 px alcanzan para leer un recibo.
async function achicar(archivo) {
  const url = URL.createObjectURL(archivo), img = new Image();
  try {
    img.src = url; await img.decode();
    const parte = Math.min(1, 2000 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(img.naturalWidth * parte); c.height = Math.round(img.naturalHeight * parte);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', .8);
  } finally { URL.revokeObjectURL(url); }
}
