export const TIPOS_ORDEN = {
  service: 'Service / preventivo',
  reparacion: 'Reparación',
  diagnostico: 'Diagnóstico',
  garantia: 'Garantía',
  siniestro: 'Siniestro / aseguradora',
  auxilio: 'Auxilio / a domicilio',
};

export const PRIORIDADES = {
  normal: { nombre: 'Normal', tono: 'slate' },
  alta: { nombre: 'Alta', tono: 'amber' },
  urgente: { nombre: 'Urgente', tono: 'red' },
};

export const COMBUSTIBLES = {
  nafta: 'Nafta',
  diesel: 'Diésel',
  gnc: 'GNC',
  nafta_gnc: 'Nafta + GNC',
  hibrido: 'Híbrido',
  electrico: 'Eléctrico',
};

export const CONDICIONES_IVA = {
  consumidor_final: 'Consumidor final',
  responsable_inscripto: 'Responsable inscripto',
  monotributo: 'Monotributo',
  exento: 'Exento',
  no_responsable: 'No responsable',
};

export const TIPO_ITEM = {
  mano_obra: 'Mano de obra',
  repuesto: 'Repuesto',
  tercero: 'Trabajo de terceros',
};

export const ESTADO_DOC = {
  vencido: { nombre: 'Vencido', tono: 'red' },
  proximo: { nombre: 'Por vencer', tono: 'amber' },
  ok: { nombre: 'Vigente', tono: 'emerald' },
  sin_fecha: { nombre: 'Sin fecha', tono: 'slate' },
};

export const ESTADOS_SINIESTRO = {
  denunciado: 'Denunciado',
  peritado: 'Peritado',
  aprobado: 'Aprobado',
  cobrado: 'Cobrado',
};

/** Link de WhatsApp con mensaje armado */
export function linkWhatsapp(numero, mensaje = '') {
  if (!numero) return null;
  let n = String(numero).replace(/\D/g, '');
  if (!n) return null;
  // Números argentinos cargados sin código de país
  if (!n.startsWith('54')) n = `549${n.replace(/^0/, '').replace(/^15/, '')}`;
  return `https://wa.me/${n}${mensaje ? `?text=${encodeURIComponent(mensaje)}` : ''}`;
}

export const ESTADOS_PRESUPUESTO = {
  borrador: { nombre: 'Borrador', tono: 'slate' },
  enviado: { nombre: 'Esperando respuesta', tono: 'amber' },
  aprobado: { nombre: 'Aprobado', tono: 'emerald' },
  aprobado_parcial: { nombre: 'Aprobado en parte', tono: 'sky' },
  rechazado: { nombre: 'Rechazado', tono: 'red' },
  vencido: { nombre: 'Vencido', tono: 'slate' },
  reemplazado: { nombre: 'Reemplazado', tono: 'slate' },
};

export const VIA_APROBACION = {
  cliente: 'el cliente (link)',
  flota: 'el responsable de flota',
  automatico: 'aprobación automática',
  taller: 'el taller',
};

export const ESTADOS_COMPRA = {
  borrador: { nombre: 'Borrador', tono: 'slate' },
  enviada: { nombre: 'Pedida', tono: 'amber' },
  recibida_parcial: { nombre: 'Recibida en parte', tono: 'sky' },
  recibida: { nombre: 'Recibida', tono: 'emerald' },
  cancelada: { nombre: 'Cancelada', tono: 'red' },
};

export const UNIDADES = {
  unidad: 'Unidad',
  litro: 'Litro',
  envase: 'Envase',
  kg: 'Kg',
  metro: 'Metro',
  juego: 'Juego',
};

/** Link público del presupuesto para mandarle al cliente */
export const linkPresupuesto = (token) => `${window.location.origin}/p/${token}`;
