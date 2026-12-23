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
    origen: ['foto', 'mano', 'nequi'].includes(g.origen) ? g.origen : 'mano',
    estado: g.estado === 'pendiente' || !total || fecha !== g.fecha || !sabida ? 'pendiente' : 'listo',
    foto: String(g.foto || '').startsWith('https://drive.google.com/') ? g.foto : '' };
}

// Manda lo del servidor, salvo en los gastos con cambios de este teléfono que aún no han salido.
const idDe = pedido => pedido.id ?? pedido.gasto.id;
function fusionar(servidor, locales, cola) {
  const sinEnviar = new Set(cola.map(idDe));
  return [...servidor.filter(g => !sinEnviar.has(g.id)), ...locales.filter(g => sinEnviar.has(g.id))];
}

// Mismo monto con un día de diferencia o menos: puede ser la misma compra por dos vías.
function posibleRepetido(gastos, nuevo) {
  return gastos.find(g => g.id !== nuevo.id && g.total === nuevo.total &&
    Math.abs(deFecha(g.fecha) - deFecha(nuevo.fecha)) <= 25 * 3600e3) || null;
}
