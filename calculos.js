// Cálculos de la app. Sin pantalla ni almacenamiento, para poder probarlos (pruebas.html).
// Un gasto: { id, fecha: 'AAAA-MM-DD', comercio, total (pesos enteros), categoria, descripcion, origen }

const CATEGORIAS = ['comida', 'transporte', 'universidad', 'ocio', 'compras', 'otros'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

const dos = n => String(n).padStart(2, '0');
const aFecha = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const deFecha = f => { const [a, m, d] = f.split('-').map(Number); return new Date(a, m - 1, d); };
const normal = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
const suma = gastos => gastos.reduce((t, g) => t + g.total, 0);

function pesos(n) {
  return '$ ' + String(Math.round(Math.abs(n))).replace(/\B(?=(\d{3})+$)/g, '.');
}

// "12.500", "$ 12,500" y "12500" son 12500. "12.500,00" también: los centavos se descartan.
function leerMonto(texto) {
  const s = String(texto).replace(/[^\d.,]/g, '').replace(/[.,]\d{1,2}$/, '');
  return Number(s.replace(/\D/g, '')) || 0;
}

function sumarMeses(mes, n) {
  const [a, m] = mes.split('-').map(Number);
  return aFecha(new Date(a, m - 1 + n, 1)).slice(0, 7);
}
const nombreMes = mes => MESES[Number(mes.slice(5, 7)) - 1];
const delMes = (gastos, mes) => gastos.filter(g => g.fecha.startsWith(mes));

function porCategoria(gastos) {
  const total = suma(gastos);
  return CATEGORIAS
    .map(categoria => ({ categoria, total: suma(gastos.filter(g => (g.categoria || 'otros') === categoria)) }))
    .filter(c => c.total > 0)
    .map(c => ({ ...c, parte: c.total / total }))
    .sort((a, b) => b.total - a.total);
}

// El mes en curso se compara con los mismos días del mes anterior; uno terminado, con el anterior completo.
function comparar(gastos, mes, hoy) {
  const antes = sumarMeses(mes, -1);
  const enCurso = hoy.startsWith(mes);
  const previos = delMes(gastos, antes).filter(g => !enCurso || g.fecha.slice(8) <= hoy.slice(8));
  if (!delMes(gastos, antes).length) return null;
  return { mes: antes, enCurso, total: suma(previos), diferencia: suma(delMes(gastos, mes)) - suma(previos) };
}

function porDia(gastos) {
  const dias = {};
  for (const g of gastos) (dias[g.fecha] ||= []).push(g);
  return Object.keys(dias).sort().reverse().map(fecha => ({ fecha, gastos: dias[fecha], total: suma(dias[fecha]) }));
}

function nombreDia(fecha, hoy) {
  const ayer = deFecha(hoy); ayer.setDate(ayer.getDate() - 1);
  if (fecha === hoy) return 'Hoy';
  if (fecha === aFecha(ayer)) return 'Ayer';
  const d = deFecha(fecha), dia = DIAS[d.getDay()];
  return `${dia[0].toUpperCase()}${dia.slice(1)} ${d.getDate()} de ${MESES[d.getMonth()]}`;
}

function buscar(gastos, texto, categoria) {
  const q = normal(texto);
  return gastos.filter(g => (!categoria || g.categoria === categoria) &&
    (!q || normal(`${g.comercio} ${g.descripcion} ${g.categoria}`).includes(q)));
}

// Aprende de las correcciones: la última categoría que él le puso a ese comercio.
function sugerirCategoria(gastos, comercio) {
  const q = normal(comercio);
  const iguales = q ? gastos.filter(g => normal(g.comercio) === q) : [];
  return iguales.length ? iguales.reduce((a, b) => (b.fecha >= a.fecha ? b : a)).categoria : null;
}

// Lo que llega de la hoja puede venir a medias o corregido a mano: se deja siempre dibujable.
function limpiar(g, hoy) {
  const fecha = /^\d{4}-\d\d-\d\d$/.test(g.fecha) && aFecha(deFecha(g.fecha)) === g.fecha ? g.fecha : hoy;
  const total = Math.max(0, Math.round(Number(g.total)) || 0);
  // Un recibo sin leer llega como 'otros': eso no lo eligió nadie, así que se deja sin marcar.
  const sabida = CATEGORIAS.includes(g.categoria) && !(g.estado === 'pendiente' && !total);
  return { id: String(g.id), fecha, comercio: String(g.comercio || ''), total,
    categoria: sabida ? g.categoria : '', descripcion: String(g.descripcion || ''),
    origen: ['foto', 'mano', 'nequi', 'fijo'].includes(g.origen) ? g.origen : 'mano',
    estado: g.estado === 'pendiente' || !total || fecha !== g.fecha || !sabida ? 'pendiente' : 'listo',
    foto: String(g.foto || '').startsWith('https://drive.google.com/') ? g.foto : '' };
}

// Manda lo del servidor, salvo en los gastos con cambios de este teléfono que aún no han salido.
const idDe = pedido => pedido.id ?? pedido.gasto?.id ?? 'ajustes';
function fusionar(servidor, locales, cola) {
  const sinEnviar = new Set(cola.map(idDe));
  return [...servidor.filter(g => !sinEnviar.has(g.id)), ...locales.filter(g => sinEnviar.has(g.id))];
}

// Mismo monto con un día de diferencia o menos: puede ser la misma compra por dos vías.
function posibleRepetido(gastos, nuevo) {
  return gastos.find(g => g.id !== nuevo.id && g.total === nuevo.total &&
    Math.abs(deFecha(g.fecha) - deFecha(nuevo.fecha)) <= 25 * 3600e3) || null;
}

// ---------- Topes, gastos fijos y resumen ----------
const SIN_AJUSTES = () => ({ topes: {}, fijos: [] });
const diasDelMes = mes => { const [a, m] = mes.split('-').map(Number); return new Date(a, m, 0).getDate(); };

function limpiarAjustes(a) {
  const topes = {};
  for (const c of CATEGORIAS) if (Number.isInteger(a?.topes?.[c]) && a.topes[c] > 0) topes[c] = a.topes[c];
  const fijos = (Array.isArray(a?.fijos) ? a.fijos : []).filter(f => f && f.id && f.total > 0 && f.dia >= 1 && f.dia <= 31 && CATEGORIAS.includes(f.categoria))
    .map(f => ({ id: String(f.id), nombre: String(f.nombre || 'Gasto fijo'), total: Math.round(f.total), categoria: f.categoria, dia: Math.round(f.dia),
      ultimo: /^\d{4}-(0[1-9]|1[0-2])$/.test(f.ultimo) ? f.ultimo : '' }));
  return { topes, fijos };
}

// Categorías que ya gastaron el 80 % de su tope o más, primero la más pasada.
function avisosDeTope(gastos, mes, topes) {
  return porCategoria(delMes(gastos, mes)).filter(c => topes[c.categoria] && c.total >= topes[c.categoria] * .8)
    .map(c => ({ categoria: c.categoria, total: c.total, tope: topes[c.categoria], parte: c.total / topes[c.categoria] }))
    .sort((a, b) => b.parte - a.parte);
}

const idFijo = id => id.match(/^fijo-(.+)-\d{4}-\d\d$/)?.[1] ?? id;   // de qué gasto fijo salió este gasto

// Los fijos que ya tocaba anotar. Si no abrió la app en meses, salen también los atrasados (hasta 12).
function fijosPorAnotar(fijos, hoy) {
  const nuevos = [], actual = hoy.slice(0, 7);
  const alDia = fijos.map(f => {
    let ultimo = f.ultimo, mes = ultimo ? sumarMeses(ultimo, 1) : actual;
    if (mes < sumarMeses(actual, -11)) mes = sumarMeses(actual, -11);
    for (; mes <= actual; mes = sumarMeses(mes, 1)) {
      const fecha = `${mes}-${dos(Math.min(f.dia, diasDelMes(mes)))}`;
      if (fecha > hoy) break;
      nuevos.push({ id: `fijo-${f.id}-${mes}`, fecha, comercio: f.nombre, total: f.total, categoria: f.categoria, descripcion: 'Gasto fijo', origen: 'fijo', estado: 'listo' });
      ultimo = mes;
    }
    return { ...f, ultimo };
  });
  return { nuevos, fijos: alDia };
}

// Marcar o quitar "se repite cada mes" en un gasto. Corregir un mes viejo no cambia lo que se anota de ahora en adelante.
function repetir(fijos, g, si, hoy, cambioDia) {
  const id = idFijo(g.id), viejo = fijos.find(f => f.id === id), otros = fijos.filter(f => f !== viejo), mes = g.fecha.slice(0, 7);
  if (!si) return otros;
  if (viejo && mes < viejo.ultimo) return fijos;
  const previo = sumarMeses(hoy.slice(0, 7), -1);   // de un gasto viejo no se rellenan los meses del medio
  return [...otros, { id, nombre: g.comercio, total: g.total, categoria: g.categoria, dia: viejo && !cambioDia ? viejo.dia : Number(g.fecha.slice(8)), ultimo: mes > previo ? mes : previo }];
}

// Lo que vale la pena saber de un mes. El cierre se estima con el ritmo diario, y los fijos se suman una sola vez.
function resumenDelMes(gastos, mes, hoy, fijos = []) {
  const del = delMes(gastos, mes).filter(g => g.total > 0);
  if (!del.length) return null;
  const enCurso = hoy.startsWith(mes), dias = enCurso ? Number(hoy.slice(8)) : diasDelMes(mes), total = suma(del);
  const deFijos = del.filter(g => g.origen === 'fijo' || fijos.some(f => f.id === g.id));
  const porVenir = suma(fijos.filter(f => f.ultimo < mes));
  const sitios = {};
  for (const g of del) if (g.comercio && !deFijos.includes(g)) { const s = sitios[normal(g.comercio)] ||= { nombre: g.comercio, total: 0, veces: 0 }; s.total += g.total; s.veces++; }
  return {
    porDia: Math.round(total / dias),
    cierre: enCurso && dias >= 5 ? Math.round(((total - suma(deFijos)) / dias * diasDelMes(mes) + suma(deFijos) + porVenir) / 1000) * 1000 : null,
    mayor: del.reduce((a, b) => (b.total > a.total ? b : a)),
    sitio: Object.values(sitios).sort((a, b) => b.total - a.total)[0] || null,
    diasSinGastar: dias - new Set(del.map(g => g.fecha)).size,
  };
}

// Lo que más repite (mismo sitio y mismo valor, dos veces o más en 60 días): se vuelve a anotar en dos toques.
function frecuentes(gastos, hoy, cuantos = 4) {
  const desde = deFecha(hoy); desde.setDate(desde.getDate() - 60);
  const cuenta = {};
  for (const g of gastos) if (g.fecha >= aFecha(desde) && g.total > 0 && g.comercio && g.categoria && g.origen !== 'fijo') {
    const c = cuenta[normal(g.comercio) + g.total] ||= { g, veces: 0 }; c.veces++; if (g.fecha > c.g.fecha) c.g = g;
  }
  return Object.values(cuenta).filter(c => c.veces > 1).sort((a, b) => b.veces - a.veces || b.g.fecha.localeCompare(a.g.fecha)).slice(0, cuantos)
    .map(({ g }) => ({ comercio: g.comercio, total: g.total, categoria: g.categoria, descripcion: g.descripcion }));
}
