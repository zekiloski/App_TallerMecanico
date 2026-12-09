/**
 * Configuración base del taller. Es idempotente: solo carga cada tabla si
 * está vacía, así que se puede correr en producción sin pisar cambios.
 */

const j = (v) => JSON.stringify(v);

async function siVacia(knex, tablaNombre, filas) {
  const [{ n }] = await knex(tablaNombre).count({ n: '*' });
  if (Number(n) > 0) return false;
  if (typeof filas === 'function') filas = await filas();
  if (filas.length) await knex(tablaNombre).insert(filas);
  return true;
}

exports.seed = async (knex) => {
  await siVacia(knex, 'configuracion', [
    {
      clave: 'taller',
      valor: j({
        nombre: 'Mi Taller',
        razon_social: '',
        cuit: '',
        condicion_iva: 'responsable_inscripto',
        direccion: '',
        localidad: '',
        telefono: '',
        whatsapp: '',
        email: '',
        logo_url: null,
      }),
    },
    {
      clave: 'facturacion',
      valor: j({
        precios_con_iva: false,
        iva_default: 21,
        alicuotas: [0, 10.5, 21, 27],
        moneda: 'ARS',
        usa_usd: true,
        cotizacion_usd: 1450,
        margen_default: 40,
        punto_venta: 1,
      }),
    },
    { clave: 'presupuestos', valor: j({ dias_vencimiento: 15, texto_pie: 'Precios sin IVA. Validez sujeta a disponibilidad de repuestos.' }) },
    { clave: 'modulos', valor: j({ portal: true, turnos_online: false, neumaticos: true }) },
  ]);

  // --- Familias ---
  await siVacia(knex, 'familias_vehiculo', [
    { codigo: 'auto', nombre: 'Autos', usa_km: true, usa_horas: false, tarifa_hora: 35000, silueta: 'auto', icono: 'car', orden: 1 },
    { codigo: 'moto', nombre: 'Motos', usa_km: true, usa_horas: false, tarifa_hora: 25000, silueta: 'moto', icono: 'bike', orden: 2 },
    { codigo: 'camioneta', nombre: 'Camionetas', usa_km: true, usa_horas: false, tarifa_hora: 40000, silueta: 'camioneta', icono: 'pickup', orden: 3 },
    { codigo: 'camion', nombre: 'Camiones', usa_km: true, usa_horas: true, tarifa_hora: 55000, silueta: 'camion', icono: 'truck', orden: 4 },
    { codigo: 'acoplado', nombre: 'Acoplados y semis', usa_km: true, usa_horas: false, tarifa_hora: 55000, silueta: 'acoplado', icono: 'trailer', orden: 5 },
  ]);

  const fam = Object.fromEntries((await knex('familias_vehiculo').select('id', 'codigo')).map((f) => [f.codigo, f.id]));

  const tipos = {
    auto: ['Sedán', 'Hatchback', 'Rural / Familiar', 'Coupé', 'SUV', 'Utilitario liviano'],
    moto: ['Calle', 'Enduro', 'Scooter', 'Cuatriciclo', 'Custom / Touring', 'Deportiva'],
    camioneta: ['Pick-up', 'SUV 4x4', 'Furgón', 'Minibús'],
    camion: ['Tractor', 'Chasis / Rígido', 'Volcador', 'Mediano / Liviano'],
    acoplado: ['Semirremolque', 'Acoplado', 'Batea', 'Tanque', 'Carretón'],
  };
  await siVacia(knex, 'tipos_vehiculo', () =>
    Object.entries(tipos).flatMap(([cod, lista]) =>
      fam[cod] ? lista.map((nombre) => ({ familia_id: fam[cod], nombre })) : []
    )
  );

  // --- Campos personalizados por familia ---
  const campo = (familia, clave, etiqueta, tipo, opciones = null, orden = 0) => ({
    familia_id: fam[familia],
    clave,
    etiqueta,
    tipo,
    opciones: opciones ? j(opciones) : null,
    orden,
  });
  await siVacia(knex, 'campos_personalizados', () =>
    [
      campo('auto', 'transmision', 'Transmisión', 'select', ['Manual', 'Automática', 'CVT'], 1),
      campo('auto', 'aire_acondicionado', 'Aire acondicionado', 'booleano', null, 2),
      campo('auto', 'gnc_equipo', 'Equipo de GNC (marca / n°)', 'texto', null, 3),
      campo('auto', 'gnc_cilindros', 'Cilindros de GNC (n° de serie)', 'texto', null, 4),
      campo('moto', 'cilindrada', 'Cilindrada (cc)', 'numero', null, 1),
      campo('moto', 'transmision', 'Transmisión final', 'select', ['Cadena', 'Correa', 'Cardán'], 2),
      campo('moto', 'alimentacion', 'Alimentación', 'select', ['Carburador', 'Inyección'], 3),
      campo('camioneta', 'traccion', 'Tracción', 'select', ['4x2', '4x4', 'AWD'], 1),
      campo('camioneta', 'caja', 'Caja', 'select', ['Manual', 'Automática'], 2),
      campo('camioneta', 'uso', 'Uso principal', 'select', ['Particular', 'Trabajo', 'Rural', 'Carga'], 3),
      campo('camioneta', 'enganche', 'Enganche', 'booleano', null, 4),
      campo('camioneta', 'cupula', 'Cúpula', 'booleano', null, 5),
      campo('camioneta', 'malacate', 'Malacate', 'booleano', null, 6),
      campo('camioneta', 'gnc_equipo', 'Equipo de GNC (marca / n°)', 'texto', null, 7),
      campo('camion', 'configuracion_ejes', 'Configuración de ejes', 'select', ['4x2', '6x2', '6x4', '8x4'], 1),
      campo('camion', 'tipo_frenos', 'Tipo de frenos', 'select', ['Neumáticos', 'Hidráulicos', 'Mixtos'], 2),
      campo('camion', 'capacidad_carga_kg', 'Capacidad de carga (kg)', 'numero', null, 3),
      campo('camion', 'tacografo', 'Tacógrafo', 'select', ['Digital', 'Analógico', 'No tiene'], 4),
      campo('camion', 'tacografo_nro', 'N° de tacógrafo', 'texto', null, 5),
      campo('camion', 'quinta_rueda', 'Quinta rueda (marca/modelo)', 'texto', null, 6),
      campo('acoplado', 'cantidad_ejes', 'Cantidad de ejes', 'numero', null, 1),
      campo('acoplado', 'capacidad_carga_kg', 'Capacidad de carga (kg)', 'numero', null, 2),
      campo('acoplado', 'tipo_frenos', 'Tipo de frenos', 'select', ['Neumáticos', 'Hidráulicos', 'Mixtos'], 3),
      campo('acoplado', 'suspension', 'Suspensión', 'select', ['Elásticos', 'Neumática'], 4),
    ].filter((c) => c.familia_id)
  );

  // --- Documentación con vencimiento ---
  await siVacia(knex, 'tipos_documentacion', [
    { codigo: 'vtv', nombre: 'VTV / RTO', familias: null, dias_aviso: 30 },
    { codigo: 'seguro', nombre: 'Seguro', familias: null, dias_aviso: 15 },
    { codigo: 'oblea_gnc', nombre: 'Oblea de GNC', familias: j(['auto', 'camioneta']), dias_aviso: 30 },
    { codigo: 'ph_gnc', nombre: 'Prueba hidráulica de cilindros GNC', familias: j(['auto', 'camioneta']), dias_aviso: 60 },
    { codigo: 'ruta', nombre: 'RUTA (Registro Único del Transporte Automotor)', familias: j(['camion', 'acoplado']), dias_aviso: 30 },
    { codigo: 'habilitacion', nombre: 'Habilitación de transporte', familias: j(['camion', 'acoplado', 'camioneta']), dias_aviso: 30 },
    { codigo: 'tacografo', nombre: 'Calibración de tacógrafo', familias: j(['camion']), dias_aviso: 30 },
  ]);

  // --- Estados de la orden ---
  await siVacia(knex, 'estados_orden', [
    { codigo: 'recibido', nombre: 'Recibido', color: 'slate', orden: 1 },
    { codigo: 'en_diagnostico', nombre: 'En diagnóstico', color: 'sky', orden: 2 },
    { codigo: 'presupuestado', nombre: 'Presupuestado', color: 'violet', orden: 3 },
    { codigo: 'aprobado', nombre: 'Aprobado', color: 'indigo', orden: 4 },
    { codigo: 'en_reparacion', nombre: 'En reparación', color: 'blue', orden: 5 },
    { codigo: 'esperando_repuestos', nombre: 'Esperando repuestos', color: 'amber', orden: 6 },
    { codigo: 'control_calidad', nombre: 'Control de calidad', color: 'cyan', orden: 7 },
    { codigo: 'listo', nombre: 'Listo para entregar', color: 'green', orden: 8 },
    { codigo: 'entregado', nombre: 'Entregado', color: 'emerald', orden: 9, es_final: true },
    { codigo: 'cancelado', nombre: 'Cancelado', color: 'red', orden: 10, es_final: true },
  ]);

  // --- Boxes / elevadores / fosas ---
  await siVacia(knex, 'boxes', [
    { nombre: 'Box 1', tipo: 'box', familias: j(['auto', 'camioneta']), orden: 1 },
    { nombre: 'Box 2', tipo: 'box', familias: j(['auto', 'camioneta']), orden: 2 },
    { nombre: 'Elevador 1', tipo: 'elevador', familias: j(['auto', 'camioneta']), orden: 3 },
    { nombre: 'Box motos', tipo: 'box', familias: j(['moto']), orden: 4 },
    { nombre: 'Fosa camiones', tipo: 'fosa', familias: j(['camion', 'acoplado', 'camioneta']), orden: 5 },
  ]);

  // --- Checklists de recepción ---
  const item = (clave, etiqueta, tipo = 'ok_mal') => ({ clave, etiqueta, tipo });
  const checklistAuto = [
    item('combustible', 'Nivel de combustible', 'nivel'),
    item('luces', 'Luces'),
    item('cubiertas', 'Cubiertas'),
    item('auxilio', 'Rueda de auxilio', 'si_no'),
    item('gato', 'Gato y llave de rueda', 'si_no'),
    item('matafuegos', 'Matafuegos', 'si_no'),
    item('balizas', 'Balizas', 'si_no'),
    item('documentacion', 'Documentación', 'si_no'),
    item('objetos', 'Objetos de valor dejados', 'texto'),
  ];
  await siVacia(knex, 'checklists', () =>
    [
      { familia: 'auto', nombre: 'Ingreso auto', items: checklistAuto },
      { familia: 'camioneta', nombre: 'Ingreso camioneta', items: [...checklistAuto.slice(0, -1), item('accesorios_4x4', 'Accesorios (enganche, malacate, cúpula)', 'texto'), checklistAuto.at(-1)] },
      {
        familia: 'moto',
        nombre: 'Ingreso moto',
        items: [
          item('combustible', 'Nivel de combustible', 'nivel'),
          item('cadena', 'Cadena / transmisión'),
          item('frenos', 'Frenos'),
          item('cubiertas', 'Cubiertas'),
          item('luces', 'Luces'),
          item('casco', 'Casco dejado', 'si_no'),
          item('accesorios', 'Accesorios dejados (baúl, alforjas…)', 'texto'),
        ],
      },
      {
        familia: 'camion',
        nombre: 'Ingreso camión',
        items: [
          item('combustible', 'Nivel de combustible', 'nivel'),
          item('niveles', 'Niveles (aceite, agua, hidráulico)'),
          item('perdidas_aire', 'Pérdidas de aire'),
          item('luces', 'Luces'),
          item('cubiertas', 'Cubiertas por posición'),
          item('quinta_rueda', 'Quinta rueda'),
          item('matafuegos', 'Matafuegos', 'si_no'),
          item('documentacion', 'Documentación a bordo', 'si_no'),
          item('tacografo', 'Tacógrafo operativo', 'si_no'),
        ],
      },
      {
        familia: 'acoplado',
        nombre: 'Ingreso acoplado / semi',
        items: [
          item('luces', 'Luces'),
          item('cubiertas', 'Cubiertas por posición'),
          item('perdidas_aire', 'Pérdidas de aire'),
          item('perno_rey', 'Perno rey / lanza'),
          item('patas', 'Patas de apoyo'),
          item('documentacion', 'Documentación', 'si_no'),
        ],
      },
    ]
      .filter((c) => fam[c.familia])
      .map((c) => ({ familia_id: fam[c.familia], nombre: c.nombre, items: j(c.items) }))
  );

  // --- Catálogo de servicios ---
  const s = (nombre, categoria, familia, horas) => ({
    nombre,
    categoria,
    familia_id: familia ? fam[familia] ?? null : null,
    horas_estandar: horas,
  });
  await siVacia(knex, 'servicios_catalogo', [
    s('Diagnóstico con escáner', 'Diagnóstico', null, 0.5),
    s('Service: aceite y filtros', 'Service', 'auto', 1),
    s('Cambio de kit de distribución', 'Motor', 'auto', 3.5),
    s('Cambio de pastillas de freno (eje)', 'Frenos', null, 1),
    s('Cambio de líquido de frenos', 'Frenos', null, 0.8),
    s('Revisión de tren delantero', 'Suspensión', null, 1),
    s('Carga de aire acondicionado', 'Climatización', 'auto', 1),
    s('Service moto: aceite y filtro', 'Service', 'moto', 0.8),
    s('Cambio de kit de transmisión (moto)', 'Transmisión', 'moto', 1),
    s('Regulación de válvulas (moto)', 'Motor', 'moto', 1.5),
    s('Aceite de diferenciales y caja transferencia', 'Transmisión', 'camioneta', 1.5),
    s('Revisión de bujes y crucetas 4x4', 'Transmisión', 'camioneta', 1),
    s('Service camión: aceite y filtros', 'Service', 'camion', 2.5),
    s('Cambio de filtro secador de aire', 'Frenos', 'camion', 0.8),
    s('Engrase de chasis y quinta rueda', 'Service', 'camion', 1.5),
    s('Regulación de frenos neumáticos', 'Frenos', 'camion', 2),
    s('Revisión de acoplado / semirremolque', 'Service', 'acoplado', 2),
  ]);

  await siVacia(knex, 'categorias_repuesto', [
    { nombre: 'Lubricantes' },
    { nombre: 'Filtros' },
    { nombre: 'Frenos' },
    { nombre: 'Suspensión' },
    { nombre: 'Transmisión' },
    { nombre: 'Motor' },
    { nombre: 'Eléctrico' },
    { nombre: 'Refrigeración' },
    { nombre: 'Neumáticos' },
    { nombre: 'Carrocería' },
    { nombre: 'Varios' },
  ]);
};
