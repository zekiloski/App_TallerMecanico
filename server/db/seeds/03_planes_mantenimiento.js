/**
 * Planes de mantenimiento de ejemplo (los del pliego). Idempotente: solo
 * carga si no hay planes. Se editan desde Mantenimiento → Planes.
 */
exports.seed = async (knex) => {
  const [{ n }] = await knex('planes_mantenimiento').count({ n: '*' });
  if (Number(n) > 0) return;

  const familias = Object.fromEntries((await knex('familias_vehiculo').select('id', 'codigo')).map((f) => [f.codigo, f.id]));
  const servicios = Object.fromEntries((await knex('servicios_catalogo').select('id', 'nombre')).map((s) => [s.nombre, s.id]));
  const t = (descripcion, { km, horas, meses, servicio, avisoKm = 1000, avisoHoras = 50, avisoDias = 30 } = {}) => ({
    descripcion,
    cada_km: km ?? null,
    cada_horas: horas ?? null,
    cada_meses: meses ?? null,
    servicio_id: servicio ? servicios[servicio] ?? null : null,
    aviso_km: avisoKm,
    aviso_horas: avisoHoras,
    aviso_dias: avisoDias,
  });

  const planes = [
    {
      familia: 'auto',
      nombre: 'Auto: plan general',
      tareas: [
        t('Aceite y filtros', { km: 10000, meses: 12, servicio: 'Service: aceite y filtros' }),
        t('Kit de distribución', { km: 60000, meses: 48, servicio: 'Cambio de kit de distribución', avisoKm: 3000, avisoDias: 60 }),
        t('Líquido de frenos', { meses: 24, servicio: 'Cambio de líquido de frenos' }),
        t('Revisión de tren delantero', { km: 20000, meses: 12, servicio: 'Revisión de tren delantero' }),
      ],
    },
    {
      familia: 'moto',
      nombre: 'Moto: plan general',
      tareas: [
        t('Aceite y filtro', { km: 4000, meses: 12, servicio: 'Service moto: aceite y filtro', avisoKm: 500 }),
        t('Revisión de kit de transmisión (desgaste)', { km: 8000, servicio: 'Cambio de kit de transmisión (moto)', avisoKm: 800 }),
        t('Regulación de válvulas (según manual)', { km: 12000, servicio: 'Regulación de válvulas (moto)', avisoKm: 1000 }),
      ],
    },
    {
      familia: 'camioneta',
      nombre: 'Camioneta: plan general',
      tareas: [
        t('Aceite y filtros', { km: 10000, meses: 12, servicio: 'Service: aceite y filtros' }),
        t('Líquido de frenos', { meses: 24, servicio: 'Cambio de líquido de frenos' }),
      ],
    },
    {
      familia: 'camioneta',
      nombre: 'Camioneta 4x4: uso rural',
      automatico: false,
      descripcion: 'Asignalo a las camionetas 4x4 que andan en campo o ripio.',
      tareas: [
        t('Aceite de diferenciales y caja transferencia', { km: 30000, meses: 24, servicio: 'Aceite de diferenciales y caja transferencia', avisoKm: 2000 }),
        t('Revisión de tren delantero (uso rural)', { km: 10000, meses: 6, servicio: 'Revisión de tren delantero' }),
        t('Bujes y crucetas', { km: 20000, servicio: 'Revisión de bujes y crucetas 4x4' }),
      ],
    },
    {
      familia: 'camion',
      nombre: 'Camión: plan general',
      tareas: [
        t('Aceite de motor y filtros (aire, combustible)', { km: 30000, horas: 500, meses: 12, servicio: 'Service camión: aceite y filtros', avisoKm: 3000 }),
        t('Filtro secador de aire', { km: 100000, meses: 12, servicio: 'Cambio de filtro secador de aire', avisoKm: 5000 }),
        t('Engrase de chasis y quinta rueda', { km: 10000, horas: 200, servicio: 'Engrase de chasis y quinta rueda', avisoKm: 1000, avisoHoras: 20 }),
        t('Frenos: revisión y regulación', { km: 40000, meses: 6, servicio: 'Regulación de frenos neumáticos', avisoKm: 3000 }),
        t('Cubiertas: control de presión y desgaste', { km: 20000, meses: 3, avisoKm: 2000, avisoDias: 15 }),
      ],
    },
    {
      familia: 'acoplado',
      nombre: 'Acoplado / semirremolque',
      tareas: [
        t('Revisión general y engrase', { km: 20000, meses: 6, servicio: 'Revisión de acoplado / semirremolque', avisoKm: 2000 }),
        t('Cubiertas: control de presión y desgaste', { km: 20000, meses: 3, avisoKm: 2000, avisoDias: 15 }),
      ],
    },
  ];

  for (const p of planes) {
    if (!familias[p.familia]) continue;
    const [planId] = await knex('planes_mantenimiento').insert({
      nombre: p.nombre,
      familia_id: familias[p.familia],
      descripcion: p.descripcion ?? null,
      automatico: p.automatico ?? true,
    });
    await knex('plan_tareas').insert(p.tareas.map((x, i) => ({ ...x, plan_id: planId, orden: i + 1 })));
  }
};
