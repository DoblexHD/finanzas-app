// Gastos inventados para ver la app funcionando. Se calculan hacia atrás desde hoy.
function gastosDeEjemplo(hoy) {
  // [comercio, categoría, qué, desde, hasta, cada cuántos días, origen]
  const habitos = [
    ['Almuerzo cafetería', 'comida', 'Almuerzo del día', 13000, 19000, 2, 'nequi'],
    ['Supermercado del barrio', 'comida', 'Mercado', 48000, 96000, 8, 'foto'],
    ['Pizzería La Esquina', 'comida', 'Pizza con amigos', 28000, 46000, 13, 'nequi'],
    ['Panadería', 'comida', 'Pan y café', 5000, 9500, 5, 'mano'],
    ['Recarga de bus', 'transporte', 'Pasajes', 12000, 24000, 6, 'mano'],
    ['Taxi', 'transporte', 'De noche a casa', 11000, 19500, 9, 'nequi'],
    ['Papelería Central', 'universidad', 'Fotocopias', 4000, 16000, 10, 'foto'],
    ['Librería', 'universidad', 'Libro de mercadeo', 52000, 78000, 41, 'foto'],
    ['Cine', 'ocio', 'Boleta y crispetas', 24000, 38000, 17, 'foto'],
    ['Tienda de juegos', 'ocio', 'Juego en oferta', 32000, 69000, 29, 'nequi'],
    ['Tienda de ropa', 'compras', 'Camiseta', 45000, 89000, 26, 'foto'],
    ['Droguería', 'otros', 'Medicamentos', 9000, 27000, 21, 'foto'],
    ['Plan de celular', 'otros', 'Paquete de datos', 14000, 14000, 30, 'nequi'],
  ];
  let semilla = 7;
  const azar = () => (semilla = (semilla * 16807) % 2147483647) / 2147483647;
  const gastos = [];
  habitos.forEach(([comercio, categoria, descripcion, min, max, cada, origen], h) => {
    for (let atras = h % cada; atras < 178; atras += Math.max(1, Math.round(cada * (0.7 + azar() * 0.6)))) {
      const d = deFecha(hoy); d.setDate(d.getDate() - atras);
      const total = Math.round((min + azar() * (max - min)) / 100) * 100;
      gastos.push({ id: `ej-${h}-${atras}`, fecha: aFecha(d), comercio, total, categoria, descripcion, origen });
    }
  });
  return gastos;
}
