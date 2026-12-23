// Pantallas. Lo que se guarda y se envía está en nube.js; sin conexión configurada se ven gastos inventados.
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const Mayus = s => s[0].toUpperCase() + s.slice(1);
const color = c => `--c:var(--${c})`;
const ORIGEN = { foto: 'Con foto', mano: 'A mano', nequi: 'Nequi', fijo: 'Fijo' };

const hoy = () => aFecha(new Date());
let gastos = cargarGastos();
let ajustes = cargarAjustes();   // topes y gastos fijos
let mes = hoy().slice(0, 7);
let filtro = '';
let editando = null;   // el gasto abierto en el formulario
let nuevo = false;     // agregarlo o completarlo, no corregirlo: se revisa si está repetido
let avisado = false;   // ya se le mostró que puede estar repetido

function cambiarLista(lista) {
  gastos = lista;
  if (!escribir(conexion ? CAJON_REAL : CAJON_EJEMPLO, gastos)) avisar('Este navegador no deja guardar. Al cerrar se pierde el cambio.');
  pintar();
}
// Todo cambio pasa por acá: se ve de una vez y queda en la cola hasta que el servidor lo reciba.
const poner = g => { cambiarLista([...gastos.filter(x => x.id !== g.id), g]); return encolar({ accion: 'guardar', gasto: g }); };
const quitar = id => { cambiarLista(gastos.filter(x => x.id !== id)); return encolar({ accion: 'borrar', id }); };

function cambiarAjustes(a) {
  ajustes = a; escribir(conexion ? CAJON_AJUSTES : CAJON_AJUSTES_EJEMPLO, a); pintar();
}
const ajustar = a => { cambiarAjustes(a); return encolar({ accion: 'ajustar', ajustes: a }); };

function anotarFijos() {
  const { nuevos, fijos } = fijosPorAnotar(ajustes.fijos, hoy());
  if (!nuevos.length) return;
  // Si ese mes ya lo anotó por otro lado (foto, chat de Gemini), no se repite.
  const faltan = nuevos.filter(n => !gastos.some(g => g.id === n.id || g.total === n.total && g.fecha.slice(0, 7) === n.fecha.slice(0, 7) && normal(g.comercio) === normal(n.comercio)));
  faltan.forEach(poner);
  ajustar({ ...ajustes, fijos });
  if (faltan.length && conexion) avisar(faltan.length === 1 ? `Gasto fijo anotado: ${pesos(faltan[0].total)} en ${faltan[0].comercio}` : `${faltan.length} gastos fijos anotados`);
}

// ---------- Dibujar ----------
const filaGasto = g => `<button class="gasto" data-id="${esc(g.id)}" style="${color(g.categoria || 'otros')}"><i></i>
  <span><b>${esc(g.comercio || 'Recibo')}</b><small>${g.estado === 'pendiente' ? 'Por completar' : Mayus(g.categoria)}${g.descripcion ? ' · ' + esc(g.descripcion) : ''} · ${ORIGEN[g.origen]}</small></span>
  <strong>${g.total ? pesos(g.total) : 'Completar'}</strong></button>`;
const listaPorDia = gs => porDia(gs).map(d =>
  `<div class="dia"><span>${nombreDia(d.fecha, hoy())}</span><span>${pesos(d.total)}</span></div>${d.gastos.map(filaGasto).join('')}`).join('');

function pintar() { pintarMes(); pintarLista(); pintarMeses(); }

function pintarMes() {
  const actual = hoy().slice(0, 7), del = delMes(gastos, mes), cats = porCategoria(del), c = comparar(gastos, mes, hoy());
  $('#nombre-mes').textContent = Mayus(nombreMes(mes)) + (mes.slice(0, 4) === actual.slice(0, 4) ? '' : ' ' + mes.slice(0, 4));
  $('#despues').disabled = mes >= actual;
  $('#antes').disabled = !gastos.some(g => g.fecha.slice(0, 7) < mes);
  $('#total').textContent = pesos(suma(del));
  $('#contra').innerHTML = !c ? 'Tu primer mes acá.' : !c.diferencia ? `Igual que en ${nombreMes(c.mes)}.` :
    `<b>${pesos(c.diferencia)} ${c.diferencia > 0 ? 'más' : 'menos'}</b> que ${c.enCurso ? 'a esta altura de' : 'en'} ${nombreMes(c.mes)}`;
  $('#torre').innerHTML = cats.map(x => `<button data-cat="${x.categoria}" style="${color(x.categoria)};--p:${x.parte}">
    <span>${Mayus(x.categoria)} <small>${porciento(x.parte)}</small></span><span>${pesos(x.total)}</span></button>`).join('')
    || '<p class="vacio">Nada anotado en este mes.<br>Toca Agregar y toma la primera foto.</p>';
  $('#avisos').innerHTML = avisosDeTope(gastos, mes, ajustes.topes).filter(a => a.parte > 1 || mes === actual).map(a => `<button class="gasto" data-cat="${a.categoria}" style="${color(a.categoria)}"><i></i>
    <span><b>${Mayus(a.categoria)} ${a.parte > 1 ? 'pasó su tope' : `va en ${porciento(a.parte)}`}</b><small>${a.parte > 1 ? 'Tope' : 'Del tope'} de ${pesos(a.tope)}</small></span>
    <strong class="${a.parte > 1 ? 'sube' : ''}">${pesos(a.tope - a.total)} ${a.parte > 1 ? 'de más' : 'quedan'}</strong></button>`).join('');
  const pend = gastos.filter(g => g.estado === 'pendiente');
  $('#pendientes').innerHTML = pend.length ? `<div class="dia"><span>${pend.length === 1 ? 'Un recibo' : pend.length + ' recibos'} por completar</span></div>${pend.map(filaGasto).join('')}` : '';
  $('#ultimos').innerHTML = listaPorDia(del.filter(g => g.estado !== 'pendiente').sort((a, b) => b.fecha.localeCompare(a.fecha)).slice(0, 5));
}
const porciento = p => p < .01 ? 'menos de 1 %' : Math.round(p * 100) + ' %';

function pintarLista() {
  const hallados = buscar(gastos, $('#q').value, filtro);
  $('#filtros').innerHTML = `<button class="ficha todas" data-filtro="" aria-pressed="${!filtro}">Todas</button>` + CATEGORIAS.map(c =>
    `<button class="ficha" data-filtro="${c}" style="${color(c)}" aria-pressed="${filtro === c}">${Mayus(c)}</button>`).join('');
  $('#encontrados').innerHTML = hallados.length ? `${hallados.length} ${hallados.length === 1 ? 'gasto' : 'gastos'}, <b>${pesos(suma(hallados))}</b>` : 'No hay gastos así. Prueba con otra palabra.';
  $('#lista').innerHTML = listaPorDia(hallados);   // ponytail: dibuja todo; partir por meses si pasa de unos 1.500 gastos
}

function pintarMeses() {
  const actual = hoy().slice(0, 7), seis = [-5, -4, -3, -2, -1, 0].map(n => sumarMeses(actual, n));
  const totales = seis.map(m => suma(delMes(gastos, m))), max = Math.max(...totales, 1);
  const corto = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' M' : Math.round(n / 1e3) + ' mil';
  $('#barras').innerHTML = seis.map((m, i) => `<button data-mes="${m}" aria-pressed="${m === mes}" aria-label="${nombreMes(m)}: ${pesos(totales[i])}">
    ${corto(totales[i])}<i style="--h:${totales[i] / max * 78}%"></i>${Mayus(nombreMes(m).slice(0, 3))}</button>`).join('');
  const c = comparar(gastos, mes, hoy()), antes = c ? c.mes : sumarMeses(mes, -1);
  $('#titulo-cambios').textContent = c ? `${Mayus(nombreMes(mes))} contra ${nombreMes(antes)}${c.enCurso ? ' a esta altura' : ''}` : Mayus(nombreMes(mes));
  const r = resumenDelMes(gastos, mes, hoy(), ajustes.fijos), dato = (que, valor, detalle = '') => `<div class="dato"><span>${que}${detalle && `<small>${esc(detalle)}</small>`}</span><b>${valor}</b></div>`;
  $('#titulo-resumen').textContent = `Así ${mes === actual ? 'va' : 'fue'} ${nombreMes(mes)}`; $('#titulo-resumen').hidden = !r;
  $('#resumen').innerHTML = !r ? '' : (r.cierre ? dato('A este ritmo cierras cerca de', pesos(r.cierre)) : '') + dato('Promedio por día', pesos(r.porDia))
    + (r.sitio ? dato('Donde más gastaste', pesos(r.sitio.total), `${r.sitio.nombre}, ${r.sitio.veces} ${r.sitio.veces === 1 ? 'vez' : 'veces'}`) : '')
    + dato('El gasto más grande', pesos(r.mayor.total), `${r.mayor.comercio}, ${r.mayor.fecha.slice(8) * 1} de ${nombreMes(mes)}`) + dato('Días sin gastar', r.diasSinGastar);
  const previos = delMes(gastos, antes).filter(g => !c?.enCurso || g.fecha.slice(8) <= hoy().slice(8));
  const de = (gs, cat) => suma(gs.filter(g => (g.categoria || 'otros') === cat));
  $('#cambios').innerHTML = CATEGORIAS.map(cat => ({ cat, ahora: de(delMes(gastos, mes), cat), dif: de(delMes(gastos, mes), cat) - de(previos, cat) }))
    .filter(x => x.ahora || x.dif).sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif)).map(x => `<button class="gasto" data-cat="${x.cat}" style="${color(x.cat)}"><i></i>
      <span><b>${Mayus(x.cat)}</b><small>${pesos(x.ahora)}</small></span>
      <strong class="${x.dif > 0 ? 'sube' : 'baja'}">${!c ? '' : x.dif ? pesos(x.dif) + (x.dif > 0 ? ' más' : ' menos') : 'igual'}</strong></button>`).join('');
}

function ver(cual) {
  for (const v of ['mes', 'lista', 'meses']) $('#v-' + v).hidden = v !== cual;
  document.querySelectorAll('nav [data-ver]').forEach(b => b.dataset.ver === cual ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  scrollTo(0, 0);
}

function abrirCategoria(cat) {
  const gs = delMes(gastos, mes).filter(g => (g.categoria || 'otros') === cat);
  $('#c-nombre').textContent = Mayus(cat);
  $('#c-resumen').innerHTML = `<b>${pesos(suma(gs))}</b> en ${nombreMes(mes)}, ${gs.length} ${gs.length === 1 ? 'gasto' : 'gastos'}`;
  $('#c-lista').innerHTML = listaPorDia(gs);
  const tope = ajustes.topes[cat], queda = tope - suma(gs);
  $('#c-tope').innerHTML = (tope ? `<div class="medidor" style="${color(cat)};--w:${Math.min(1, suma(gs) / tope) * 100}%"><i></i></div><p class="contra">${queda < 0 ? `<b class="sube">${pesos(queda)} de más</b> sobre` : `Quedan <b>${pesos(queda)}</b> de`} tu tope de ${pesos(tope)}</p>` : '')
    + `<button class="enlace" data-tope="${cat}">${tope ? 'Cambiar el tope' : 'Ponerle un tope al mes'}</button>`;
  $('#d-cat').showModal();
}

// ---------- Topes y gastos fijos ----------
let topesAbiertos = false;
function abrirAjustes(cat) {
  topesAbiertos = true;
  $('#a-topes').innerHTML = CATEGORIAS.map(c => `<label class="tope" style="${color(c)}"><i></i><span>${Mayus(c)}</span><input inputmode="numeric" autocomplete="off" placeholder="Sin tope" data-c="${c}" value="${ajustes.topes[c] ? pesos(ajustes.topes[c]) : ''}"></label>`).join('');
  $('#a-fijos').innerHTML = [...ajustes.fijos].sort((a, b) => a.dia - b.dia).map(f => `<div class="gasto fijo" style="${color(f.categoria)}"><i></i>
    <span><b>${esc(f.nombre)}</b><small>${pesos(f.total)}, el ${f.dia} de cada mes</small></span><button class="enlace" data-quitar="${esc(f.id)}">Quitar</button></div>`).join('')
    || '<p class="contra">Arriendo, celular, suscripciones: los pones una vez y se anotan solos cada mes.</p>';
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('#d-ajustes').showModal();
  if (cat) $(`#a-topes [data-c=${cat}]`).focus();
}
$('#a-topes').oninput = e => { const n = leerMonto(e.target.value); e.target.value = n ? pesos(n) : ''; };
// Se guarda al cerrar, sea como sea que cierre. El evento close solo no basta: puede llegar tarde.
function guardarTopes() {
  if (!topesAbiertos) return;
  topesAbiertos = false;
  const topes = {};
  document.querySelectorAll('#a-topes input').forEach(i => { const n = leerMonto(i.value); if (n) topes[i.dataset.c] = n; });
  if (CATEGORIAS.some(c => topes[c] !== ajustes.topes[c])) { ajustar({ ...ajustes, topes }); avisar('Topes guardados'); }
}
$('#d-ajustes').onclose = guardarTopes;
function quitarFijo(id) {
  const f = ajustes.fijos.find(x => x.id === id);
  guardarTopes(); $('#d-ajustes').close();
  ajustar({ ...ajustes, fijos: ajustes.fijos.filter(x => x.id !== id) });
  avisar(`${f.nombre} ya no se anota solo`, () => ajustar({ ...ajustes, fijos: [...ajustes.fijos, f] }));
}
$('#a-nuevo').onclick = () => abrirGasto(vacio('mano'), '', 'Pon la última fecha en que lo pagaste.', true);
$('#ajustes').onclick = () => abrirAjustes();

// ---------- Agregar y corregir ----------
async function abrirGasto(g, foto, lectura = '', repite = false) {
  const existe = gastos.some(x => x.id === g.id), pendiente = g.estado === 'pendiente';
  editando = g; avisado = false; nuevo = !existe || pendiente;
  $('#f-total').value = g.total ? pesos(g.total) : '';
  $('#f-comercio').value = g.comercio; $('#f-fecha').value = g.fecha; $('#f-fecha').max = hoy(); $('#f-desc').value = g.descripcion;
  $('#f-cats').innerHTML = CATEGORIAS.map(c => `<label style="${color(c)}"><input type="radio" name="cat" value="${c}" ${c === g.categoria ? 'checked' : ''}><span class="ficha">${Mayus(c)}</span></label>`).join('');
  $('#comercios').innerHTML = [...new Set(gastos.map(x => x.comercio))].map(c => `<option value="${esc(c)}">`).join('');
  $('#f-repite').checked = repite || ajustes.fijos.some(f => f.id === idFijo(g.id));
  $('#f-aviso').textContent = ''; $('#f-guardar').textContent = nuevo ? 'Guardar' : 'Guardar cambios';
  $('#f-borrar').hidden = !existe; $('#f-cancelar').textContent = pendiente ? 'Dejar para después' : 'Cancelar';
  mostrarFoto(foto, g.foto, lectura || (pendiente ? 'Falta completar este recibo.' : ''));
  document.querySelectorAll('dialog[open]').forEach(d => d.close());
  $('#d-gasto').showModal();
  if (!g.total && (!lectura || repite)) $('#f-total').focus();
  if (!foto && g.origen === 'foto') {   // sin internet la foto sigue en la cola: se muestra para poder escribirlo a mano
    const guardada = await fotoEnCola(g.id);
    if (guardada && editando === g) mostrarFoto(guardada, '', 'Esta foto se leerá cuando haya internet. También puedes escribirlo ya.');
  }
}
function mostrarFoto(imagen, enlace, texto) {
  $('#f-foto').hidden = !imagen && !enlace && !texto; $('#f-foto img').hidden = !imagen; $('#f-enlace').hidden = !enlace;
  if (imagen) $('#f-foto img').src = imagen;
  if (enlace) $('#f-enlace').href = enlace;
  $('#f-lectura').textContent = texto;
}
// Llegó la lectura de la foto con el formulario abierto: se llena solo lo que él no haya escrito.
function llenar(g, aviso) {
  if (!leerMonto($('#f-total').value) && g.total) $('#f-total').value = pesos(g.total);
  if (!$('#f-comercio').value) $('#f-comercio').value = g.comercio;
  if (!$('#f-desc').value) $('#f-desc').value = g.descripcion;
  if ($('#f-fecha').value === editando.fecha) $('#f-fecha').value = g.fecha;
  const c = sugerirCategoria(gastos.filter(x => x.id !== g.id && x.categoria), g.comercio) || g.categoria;
  if (c && !$('#f-cats :checked')) $(`#f-cats [value=${c}]`).checked = true;
  editando = g;
  $('#f-lectura').textContent = aviso || (g.total ? 'Listo. Revisa y guarda.' : 'No se pudo leer. Escríbelo tú.');
  if (g.foto) { $('#f-enlace').href = g.foto; $('#f-enlace').hidden = false; }
}
const vacio = origen => ({ id: crypto.randomUUID?.() || String(Date.now()), fecha: hoy(), comercio: '', total: 0, categoria: '', descripcion: '', origen, estado: 'listo' });

$('#f-total').oninput = e => { const n = leerMonto(e.target.value); e.target.value = n ? pesos(n) : ''; };
$('#f-comercio').onchange = e => {
  const c = sugerirCategoria(gastos, e.target.value);
  if (c && !$('#f-cats :checked')) $(`#f-cats [value=${c}]`).checked = true;
};
$('#f').onsubmit = e => {
  e.preventDefault();
  const g = { ...editando, estado: 'listo', total: leerMonto($('#f-total').value), comercio: $('#f-comercio').value.trim() || 'Sin nombre', fecha: $('#f-fecha').value,
    categoria: $('#f-cats :checked')?.value, descripcion: $('#f-desc').value.trim() };
  const falta = !g.total ? 'Falta el total.' : !g.categoria ? 'Elige en qué fue.' : !g.fecha ? 'Falta la fecha.' : g.fecha > hoy() ? 'Esa fecha todavía no llega.' : '';
  if (falta) return void ($('#f-aviso').textContent = falta);
  const igual = posibleRepetido(gastos, g);
  if (igual && !avisado && nuevo) {
    avisado = true; $('#f-guardar').textContent = 'Guardar igual';
    return void ($('#f-aviso').textContent = `Ya hay uno de ${pesos(igual.total)} en ${igual.comercio}, ${nombreDia(igual.fecha, hoy()).toLowerCase()}. ¿Es otro?`);
  }
  const previo = gastos.find(x => x.id === g.id);
  mes = g.fecha.slice(0, 7);
  const antes = ajustes, fijos = repetir(antes.fijos, g, $('#f-repite').checked, hoy(), previo && previo.fecha !== g.fecha), cambio = JSON.stringify(fijos) !== JSON.stringify(antes.fijos);
  $('#d-gasto').close(); poner(g);
  if (cambio) { ajustar({ ...antes, fijos }); anotarFijos(); }
  avisar(`Guardado: ${pesos(g.total)} en ${g.comercio}`, () => { previo ? poner(previo) : quitar(g.id); if (cambio) ajustar(antes); });
};
$('#f-borrar').onclick = () => {
  const previo = gastos.find(x => x.id === editando.id);
  $('#d-gasto').close(); quitar(editando.id); avisar('Gasto borrado', previo && (() => poner(previo)));
};

document.querySelectorAll('.foto').forEach(i => i.onchange = async () => {
  const f = i.files[0]; i.value = '';
  if (!f) return;
  let foto;
  try { foto = await achicar(f); } catch { return avisar('No pude abrir esa imagen. Prueba con otra.'); }
  if (!conexion) return abrirGasto({ ...vacio('foto'), comercio: 'Supermercado del barrio', total: 64300, categoria: 'comida', descripcion: 'Mercado' }, foto, 'Lectura de ejemplo: falta conectar tu Google.');
  const g = { ...vacio('foto'), estado: 'pendiente' };
  if (!await encolar({ accion: 'leer', id: g.id, imagen: foto.split(',')[1], mime: 'image/jpeg' }))
    return abrirGasto({ ...g, estado: 'listo' }, foto, 'No pude guardar la foto en este teléfono. Escribe el gasto a mano.');
  cambiarLista([...gastos, g]);
  abrirGasto(g, foto, navigator.onLine ? 'Leyendo el recibo…' : 'Sin internet. Se leerá después, o escríbelo ya.');
});

let reloj;
function avisar(texto, deshacer) {
  const t = $('#tostada'); clearTimeout(reloj);
  t.firstElementChild.textContent = texto; t.hidden = false;
  t.lastElementChild.hidden = !deshacer;
  t.lastElementChild.onclick = () => { t.hidden = true; deshacer(); };
  reloj = setTimeout(() => t.hidden = true, 6000);
}

// ---------- Toques ----------
document.addEventListener('click', e => {
  const b = e.target.closest('button'), d = b?.dataset;
  if (e.target.matches('#d-ajustes') || b?.matches('#d-ajustes .cerrar, #a-nuevo')) guardarTopes();
  if (e.target.matches('dialog')) return e.target.close();   // tocar afuera cierra
  if (!b) return;
  if (b.matches('.cerrar')) b.closest('dialog').close();
  else if (d.ver) ver(d.ver);
  else if (d.id) { const g = gastos.find(x => x.id === d.id); if (g) abrirGasto(g); }
  else if (d.cat) abrirCategoria(d.cat);
  else if (d.tope) abrirAjustes(d.tope);
  else if (d.quitar) quitarFijo(d.quitar);
  else if (d.repetir) repetirGasto(frecuentes(gastos, hoy())[d.repetir]);
  else if (d.mes) { mes = d.mes; pintar(); }
  else if ('filtro' in d) { filtro = d.filtro; pintarLista(); }
});
$('#antes').onclick = () => { mes = sumarMeses(mes, -1); pintar(); };
$('#despues').onclick = () => { mes = sumarMeses(mes, 1); pintar(); };
$('#nuevo').onclick = () => {
  const f = frecuentes(gastos, hoy());
  $('#otra-vez').hidden = !f.length;
  $('#otra-vez div').innerHTML = f.map((g, i) => `<button class="ficha" data-repetir="${i}" style="${color(g.categoria)}">${esc(g.comercio)} ${pesos(g.total)}</button>`).join('');
  $('#d-nuevo').showModal();
};
function repetirGasto(f) {
  const g = { ...vacio('mano'), ...f };
  $('#d-nuevo').close(); mes = hoy().slice(0, 7); poner(g);
  avisar(`Guardado: ${pesos(g.total)} en ${g.comercio}`, () => quitar(g.id));
}
$('#a-mano').onclick = () => abrirGasto(vacio('mano'));
$('#q').oninput = pintarLista;
$('#reiniciar').onclick = () => { const antes = gastos, a = ajustes; mes = hoy().slice(0, 7); cambiarAjustes(ajustesDeEjemplo(hoy())); cambiarLista(gastosDeEjemplo(hoy())); anotarFijos(); avisar('Volvieron los gastos de ejemplo', () => { cambiarAjustes(a); cambiarLista(antes); }); };

// ---------- Conexión ----------
function pintarConexion(texto) {
  $('#nota').textContent = conexion ? texto : 'Los gastos que ves son inventados.';
  $('#conectar').textContent = conexion ? 'Cambiar conexión' : 'Conectar con tu Google';
  $('#reiniciar').hidden = $('#demo').hidden = !!conexion;
}
$('#conectar').onclick = $('#demo').onclick = () => { $('#c-url').value = conexion?.url || ''; $('#c-clave').value = ''; $('#c-aviso').textContent = ''; $('#d-conexion').showModal(); };
$('#c').onsubmit = async e => {
  e.preventDefault();
  const boton = $('#c-guardar'); boton.disabled = true; boton.textContent = 'Conectando…'; $('#c-aviso').textContent = '';
  const error = await conectar($('#c-url').value.trim(), $('#c-clave').value.trim());
  boton.disabled = false; boton.textContent = 'Conectar';
  if (error) return void ($('#c-aviso').textContent = error);
  $('#c-clave').value = ''; $('#d-conexion').close(); avisar('Conectado con tu Google');
};

pintar(); pintarConexion(''); ver('mes');
if (conexion) sincronizar(); else anotarFijos();

// Para que abra sin internet. En las pruebas locales no se usa, porque escondería los cambios.
if (location.protocol === 'https:') navigator.serviceWorker?.register('sin-internet.js').catch(() => {});
