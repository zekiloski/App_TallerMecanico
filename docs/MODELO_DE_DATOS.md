# Modelo de datos — Taller multimarca

MySQL/MariaDB con Knex. Todas las tablas tienen `id` autoincremental. Las tablas de negocio tienen además `created_at` y `updated_at`.
Los montos son `DECIMAL(14,2)`, y las cantidades y los km/horas son `DECIMAL(12,2)` o `INT`.
Los precios se guardan **sin IVA**: el taller es Responsable Inscripto y el IVA (21 % o 10,5 %) se calcula por línea.

> Criterio de adaptabilidad: lo que cambia de un taller a otro (familias, tipos, campos técnicos, checklists, estados, documentación, planes) son **filas en tablas de configuración**, no columnas fijas. Los valores de los campos personalizados se guardan en una columna JSON del vehículo.

---

## 1. Núcleo y seguridad

| Tabla | Campos principales | Notas |
|---|---|---|
| `configuracion` | `clave` (único), `valor` JSON | Datos del taller, logo, IVA por defecto, cotización USD, márgenes, vencimiento de presupuestos y módulos activos (portal, turnos online). |
| `usuarios` | `nombre`, `email` (único), `password_hash`, `rol`, `telefono`, `cliente_id` (null), `activo`, `ultimo_login` | `rol` puede ser `admin`, `administracion`, `jefe_taller`, `mecanico`, `flota` o `cliente`. `cliente_id` vincula a los usuarios del portal (flota o cliente) con su cliente. |
| `permisos_rol` | `rol`, `permiso`, `permitido` | Permisos finos, editables desde Configuración. Cada rol ya trae los suyos por defecto. |
| `auditoria` | `usuario_id`, `accion`, `entidad`, `entidad_id`, `detalle` JSON, `ip`, `created_at` | Registra cada alta, modificación, baja, login y cambio de estado. |
| `secuencias` | `clave` (único), `ultimo` | Numera órdenes, presupuestos, compras, comprobantes y recibos. |
| `archivos` | `entidad`, `entidad_id`, `categoria` (foto, documento, firma, logo), `ruta`, `nombre_original`, `mime`, `tamano`, `usuario_id` | Tabla polimórfica: guarda fotos de órdenes, recepciones, documentos de vehículos y firmas. |

## 2. Familias de vehículos (configurables)

| Tabla | Campos principales | Notas |
|---|---|---|
| `familias_vehiculo` | `codigo` (auto, moto, camioneta, camion, acoplado), `nombre`, `activa`, `usa_km`, `usa_horas`, `tarifa_hora` (ARS), `silueta`, `orden` | Un taller solo de motos desactiva el resto. Camión y acoplado tienen `usa_horas` y usan su propia silueta para el diagrama de daños. |
| `tipos_vehiculo` | `familia_id`, `nombre`, `activo` | Por ejemplo: sedán, hatchback, pick-up, enduro, scooter, cuatriciclo, tractor, chasis, semirremolque, acoplado. |
| `campos_personalizados` | `familia_id`, `clave`, `etiqueta`, `tipo` (texto, número, select, booleano, fecha), `opciones` JSON, `requerido`, `orden`, `activo` | Por ejemplo: en motos, cilindrada, tipo y transmisión; en camionetas, tracción, caja y equipamiento; en camiones, configuración de ejes, tipo de frenos, capacidad de carga y tacógrafo. |

## 3. Clientes y flotas

| Tabla | Campos principales | Notas |
|---|---|---|
| `clientes` | `tipo` (particular / empresa), `nombre` (o razón social), `doc_tipo` (DNI, CUIT, CUIL), `doc_numero`, `condicion_iva`, `telefono`, `whatsapp`, `email`, `direccion`, `localidad`, `provincia`, `limite_aprobacion_auto`, `dias_cc`, `limite_credito`, `notas`, `activo` | Si `limite_aprobacion_auto` es mayor que 0, los presupuestos por debajo de ese monto se aprueban solos. |
| `centros_costo` | `cliente_id`, `nombre`, `direccion`, `activo` | Sucursales o centros de costo de una flota. |
| `responsables_flota` | `cliente_id`, `usuario_id`, `centro_costo_id` (null), `limite_aprobacion`, `recibe_avisos` | Cada responsable aprueba presupuestos hasta su límite y, si tiene centro de costo, solo ve los vehículos de ese centro. |

## 4. Vehículos

| Tabla | Campos principales | Notas |
|---|---|---|
| `vehiculos` | `cliente_id`, `centro_costo_id`, `familia_id`, `tipo_id`, `dominio` (índice), `marca`, `modelo`, `version`, `anio`, `vin`, `nro_motor`, `combustible` (nafta, diésel, GNC, híbrido, eléctrico, nafta+GNC), `color`, `titular`, `km_actual`, `horas_actual`, `fecha_ultima_lectura`, `datos_extra` JSON, `esquema_ejes` JSON, `foto_id`, `activo`, `notas` | `datos_extra` guarda los campos personalizados. `esquema_ejes` define la disposición de las cubiertas, por ejemplo `[{eje:1,tipo:"direccional",duales:false},{eje:2,tipo:"traccion",duales:true}]`. |
| `vehiculo_vinculos` | `tractor_id`, `remolque_id`, `desde`, `hasta` | Vincula un tractor con su acoplado o semirremolque y guarda el historial de enganches. El remolque es un vehículo más, con su propio historial. |
| `lecturas` | `vehiculo_id`, `fecha`, `km`, `horas`, `origen` (taller, orden, portal, flota), `usuario_id`, `orden_id` | Cada lectura actualiza `km_actual` y `horas_actual` y recalcula los vencimientos de mantenimiento. |
| `tipos_documentacion` | `codigo`, `nombre`, `familias` JSON, `dias_aviso`, `activo` | Por ejemplo: VTV/RTO, seguro, oblea GNC, prueba hidráulica de cilindros GNC, RUTA, habilitación y tacógrafo. |
| `vehiculo_documentos` | `vehiculo_id`, `tipo_documentacion_id`, `numero`, `entidad`, `fecha_emision`, `fecha_vencimiento`, `notas` | Los adjuntos se guardan en `archivos`. El GNC se resuelve acá (oblea y prueba hidráulica) junto con los datos del equipo en `datos_extra`. |

## 5. Neumáticos por posición

| Tabla | Campos principales | Notas |
|---|---|---|
| `neumaticos` | `codigo`, `marca`, `modelo`, `medida`, `serie_dot`, `estado` (stock, montado, recapado, descartado), `profundidad_inicial`, `profundidad_actual`, `cant_recapados`, `costo`, `cliente_id` (dueño de la cubierta, null), `vehiculo_id` (null), `posicion` (null), `km_montaje`, `horas_montaje`, `km_acumulados` | La posición usa un código armado a partir de `esquema_ejes`: `E1-I`, `E1-D`, `E2-IE`, `E2-II`, `E2-DI`, `E2-DE` o `AUX`. |
| `neumatico_movimientos` | `neumatico_id`, `tipo` (montaje, desmontaje, rotación, recapado, medición, descarte), `vehiculo_id`, `posicion_origen`, `posicion_destino`, `km`, `horas`, `profundidad`, `orden_id`, `usuario_id`, `fecha`, `notas` | Es el historial de cada cubierta. Con él se calcula el rendimiento en km por cubierta. |

## 6. Recepción

| Tabla | Campos principales | Notas |
|---|---|---|
| `checklists` | `familia_id`, `nombre`, `items` JSON `[{clave,etiqueta,tipo:"ok_mal"\|"si_no"\|"nivel"\|"texto"}]`, `activo` | Hay un checklist por familia y es editable. |
| `recepciones` | `orden_id`, `vehiculo_id`, `fecha`, `km`, `horas`, `nivel_combustible`, `checklist_id`, `checklist_resultado` JSON, `danos` JSON `[{x,y,tipo,nota}]`, `silueta`, `observaciones`, `firma_archivo_id`, `entregado_por`, `usuario_id` | La recepción genera el PDF de constancia de ingreso. Las fotos van en `archivos`. |

## 7. Órdenes de trabajo

| Tabla | Campos principales | Notas |
|---|---|---|
| `estados_orden` | `codigo`, `nombre`, `color`, `orden`, `es_final`, `activo` | Los nueve estados más Cancelado. El nombre es editable, el código es fijo. |
| `boxes` | `nombre`, `tipo` (box, elevador, fosa, box grande), `familias` JSON, `activo` | Indica qué familias pueden entrar en cada box. |
| `servicios_catalogo` | `nombre`, `categoria`, `familia_id` (null), `horas_estandar`, `precio` (null), `activo` | |
| `ordenes` | `numero`, `cliente_id`, `vehiculo_id`, `centro_costo_id`, `tipo` (service, reparación, diagnóstico, garantía, siniestro, auxilio), `prioridad` (normal, alta, urgente), `estado_id`, `box_id`, `turno_id`, `problema_reportado`, `diagnostico`, `km_ingreso`, `horas_ingreso`, `km_egreso`, `horas_egreso`, `recomendaciones`, `proximo_km`, `proxima_fecha`, `fecha_ingreso`, `fecha_prometida`, `fecha_entrega`, `moneda`, `subtotal`, `iva`, `total`, `token_seguimiento`, `creado_por` | |
| `orden_mecanicos` | `orden_id`, `usuario_id`, `principal` | |
| `orden_items` | `orden_id`, `tipo` (mano de obra, repuesto, tercero), `descripcion`, `servicio_id`, `repuesto_id`, `proveedor_id`, `mecanico_id`, `cantidad`, `precio_unitario`, `costo_unitario`, `alicuota_iva`, `descuento_pct`, `subtotal`, `presupuesto_item_id` | Cada repuesto genera un movimiento de stock. En mano de obra, la tarifa sugerida es la de la familia del vehículo. |
| `orden_dtc` | `orden_id`, `codigo`, `descripcion`, `sistema`, `estado` (activo, pendiente, borrado) | |
| `orden_historial` | `orden_id`, `estado_id`, `usuario_id`, `nota`, `created_at` | |
| `orden_tiempos` | `orden_id`, `mecanico_id`, `inicio`, `fin`, `minutos`, `nota` | Registra cuándo cada mecánico inicia, pausa y finaliza. |
| `siniestros` | `orden_id`, `aseguradora`, `nro_siniestro`, `poliza`, `franquicia`, `monto_aseguradora`, `monto_cliente`, `perito`, `estado` | |

## 8. Presupuestos

| Tabla | Campos principales | Notas |
|---|---|---|
| `presupuestos` | `numero`, `version`, `presupuesto_origen_id`, `orden_id` (null), `cliente_id`, `vehiculo_id`, `estado` (borrador, enviado, aprobado, aprobado parcial, rechazado, vencido, reemplazado), `fecha_vencimiento`, `token`, `subtotal`, `iva`, `total`, `aprobado_via` (cliente, flota, automático, taller), `aprobado_por_usuario_id`, `fecha_respuesta`, `notas` | Si se modifica un presupuesto, se crea una nueva versión y la anterior queda en estado "reemplazado". |
| `presupuesto_items` | Los mismos campos que `orden_items`, más `estado` (pendiente, aprobado, rechazado) | El cliente puede aprobar o rechazar cada ítem por separado. |

## 9. Mantenimiento preventivo

| Tabla | Campos principales | Notas |
|---|---|---|
| `planes_mantenimiento` | `nombre`, `familia_id`, `marca` (null), `modelo` (null), `activo` | |
| `plan_tareas` | `plan_id`, `descripcion`, `servicio_id`, `cada_km`, `cada_horas`, `cada_meses`, `aviso_km`, `aviso_horas`, `aviso_dias` | La tarea vence según el disparador que ocurra primero. |
| `vehiculo_planes` | `vehiculo_id`, `plan_id` | Planes asignados a mano, además del que le corresponde automáticamente por familia, marca o modelo. |
| `vehiculo_mantenimiento` | `vehiculo_id`, `plan_tarea_id`, `ultimo_km`, `ultimas_horas`, `ultima_fecha`, `proximo_km`, `proximas_horas`, `proxima_fecha`, `estado` (ok, próximo, vencido), `ultima_orden_id` | Guarda el estado calculado de cada tarea en cada vehículo. |

## 10. Turnos

| Tabla | Campos principales | Notas |
|---|---|---|
| `turnos` | `cliente_id`, `vehiculo_id`, `box_id`, `servicio_id`, `inicio`, `fin`, `estado` (pendiente, confirmado, cancelado, convertido), `origen` (taller, portal), `contacto_nombre`, `contacto_telefono`, `notas` | La orden que sale de un turno se encuentra por `ordenes.turno_id`. Los campos de contacto sirven para turnos de gente que todavía no está cargada como cliente. |

## 11. Inventario, proveedores y compras

| Tabla | Campos principales | Notas |
|---|---|---|
| `categorias_repuesto` | `nombre`, `padre_id` | Lubricantes, filtros, frenos, suspensión, transmisión, eléctrico y neumáticos. |
| `repuestos` | `codigo_interno` (único), `codigo_original`, `descripcion`, `marca`, `categoria_id`, `unidad` (unidad, litro, envase, kg, metro), `ubicacion`, `moneda_costo` (ARS o USD), `costo`, `margen_pct`, `precio_venta`, `alicuota_iva`, `stock_actual`, `stock_minimo`, `activo` | Con costo en USD, el precio se calcula con la cotización vigente. |
| `repuesto_equivalencias` | `repuesto_id`, `codigo`, `marca`, `equivalente_id` (null) | |
| `repuesto_compatibilidad` | `repuesto_id`, `familia_id`, `marca`, `modelo`, `anio_desde`, `anio_hasta` | |
| `stock_movimientos` | `repuesto_id`, `tipo` (entrada, salida, ajuste), `cantidad`, `costo_unitario`, `stock_resultante`, `ref_tipo` (orden, compra, ajuste), `ref_id`, `usuario_id`, `nota` | Permite rastrear cada movimiento de stock. |
| `proveedores` | `razon_social`, `cuit`, `condicion_iva`, `rubro`, `telefono`, `email`, `direccion`, `contacto`, `notas`, `activo` | Incluye a los talleres de terceros (tornería, rectificación y otros). |
| `compras` | `numero`, `proveedor_id`, `estado` (borrador, enviada, recibida parcial, recibida, cancelada), `fecha`, `urgente`, `orden_id` (null), `moneda`, `total`, `notas` | |
| `compra_items` | `compra_id`, `repuesto_id`, `descripcion`, `cantidad`, `cantidad_recibida`, `costo_unitario` | Al recibir la compra se ingresa el stock. |

## 12. Caja, cobros y cuenta corriente

| Tabla | Campos principales | Notas |
|---|---|---|
| `cajas` | `fecha`, `abierta_por`, `monto_apertura`, `cerrada_por`, `monto_declarado`, `monto_sistema`, `diferencia`, `estado` | Una caja por día, con su cierre. |
| `caja_movimientos` | `caja_id`, `tipo` (ingreso, egreso), `concepto`, `medio`, `monto`, `usuario_id` | Gastos varios y retiros. |
| `comprobantes` | `tipo` (interno, A, B, C, NC…), `punto_venta`, `numero`, `cliente_id`, `orden_id`, `fecha`, `neto`, `iva`, `total`, `cae`, `cae_vencimiento`, `estado`, `datos_afip` JSON | Hoy solo se emiten comprobantes internos. La tabla ya queda lista para AFIP/ARCA. |
| `cobros` | `caja_id`, `cliente_id`, `orden_id`, `comprobante_id`, `pagador` (cliente, aseguradora), `medio` (efectivo, transferencia, débito, crédito, cheque, e-cheq, cuenta corriente), `monto`, `cuotas`, `referencia`, `fecha_cheque`, `usuario_id`, `anulado` | Admite pagos parciales. |
| `cc_movimientos` | `cliente_id`, `tipo` (débito, crédito), `concepto`, `orden_id`, `comprobante_id`, `cobro_id`, `monto`, `fecha`, `fecha_vencimiento` | El saldo de la cuenta corriente es la suma de débitos menos la suma de créditos. |

## 13. Notificaciones

| Tabla | Campos principales | Notas |
|---|---|---|
| `notificaciones` | `canal` (WhatsApp, email), `destino`, `asunto`, `mensaje`, `entidad`, `entidad_id`, `estado` (generada, enviada, error), `usuario_id`, `enviado_at` | En WhatsApp, la app arma el link `wa.me` y queda registrado. |

---

## Relaciones clave (resumen)

```
clientes 1─N vehiculos 1─N ordenes 1─N orden_items ─→ repuestos ─→ stock_movimientos
clientes 1─N centros_costo, responsables_flota ─→ usuarios
familias_vehiculo 1─N tipos_vehiculo / campos_personalizados / checklists / planes_mantenimiento
vehiculos N─N vehiculos (vehiculo_vinculos: tractor ↔ semirremolque, con historial)
vehiculos 1─N lecturas / vehiculo_documentos / neumaticos(montados) / vehiculo_mantenimiento
ordenes 1─1 recepciones, 1─1 siniestros, 1─N orden_dtc / orden_historial / orden_tiempos
presupuestos (versionados) 1─N presupuesto_items ─→ se copian a orden_items al aprobar
compras 1─N compra_items ─→ stock_movimientos (al recibir)
cobros ─→ cajas, cc_movimientos, comprobantes
```

Son 52 tablas en total. Las migraciones están en `server/db/migrations` y se dividen por dominio: núcleo, vehículos, catálogos e inventario, órdenes, mantenimiento y neumáticos, y caja.

**Ajustes respecto de la primera versión aprobada:**
- Se agregó `vehiculo_planes`.
- Se agregó `neumaticos.cliente_id`.
- Se sacaron `ordenes.presupuesto_id` y `turnos.orden_id`. Generaban referencias circulares y la relación ya se obtiene desde `presupuestos.orden_id` y `ordenes.turno_id`.
- Fase 3 (migración `007_fase3`): `presupuestos.comentario_cliente`, `respondido_por` y `respuesta_ip` guardan quién respondió desde el link y qué comentó. `compras.numero_factura` y `compras.fecha_recepcion` registran la recepción.
- Fase 4 (migración `008_fase4`):
  - `planes_mantenimiento.automatico` indica si el plan se aplica solo por familia, marca y modelo, o si se asigna a mano con `vehiculo_planes`.
  - `notificaciones.tipo` y `notificaciones.cliente_id` sirven para no repetir avisos y para ver el historial por cliente.
  - `turnos.recordatorio_at` evita mandar dos veces el recordatorio del turno.
- Fase 5 (migración `009_fase5`):
  - `cobros.numero` es el número de recibo. Un recibo puede tener varias filas, una por medio de pago. `cobros.notas`, `anulado_motivo`, `anulado_at` y `anulado_por` registran la anulación. Un recibo solo se anula mientras su caja siga abierta.
  - `cc_movimientos.origen` (orden, pago, ajuste) y `cc_movimientos.usuario_id`. Solo los ajustes manuales se pueden borrar. Lo vencido se calcula aplicando los pagos a las deudas más viejas primero.
  - `comprobantes.anulado_motivo` y `comprobantes.observaciones`. Hoy se emiten comprobantes internos tipo X, con numeración propia por punto de venta (configuración `facturacion.punto_venta`).
  - `siniestros.fecha_denuncia` y `siniestros.notas`. En un siniestro, la aseguradora debe `monto_aseguradora` y el cliente el resto del total. Cuando la aseguradora termina de pagar, el siniestro pasa a "cobrado".
  - Configuración `portal`: `activo`, `seguimiento`, `turnos_online`, `carga_lecturas` y `dias_anticipacion_turno`. Los clientes particulares entran al portal con un usuario de rol `cliente` vinculado por `usuarios.cliente_id`.
- `vehiculos.esquema_ejes` guarda un esquema de ejes propio para un vehículo. Si está vacío, los ejes se arman según la familia y los campos `configuracion_ejes` (camión 4x2, 6x2, 6x4 u 8x4) o `cantidad_ejes` (acoplado). Las posiciones son `E{eje}-I`/`-D` en ejes simples, `E{eje}-IE`/`-II`/`-DI`/`-DE` en ejes duales, `AUX` para el auxilio y `D`/`T` en motos.
