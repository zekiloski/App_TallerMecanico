# Prompt — App de gestión de mantenimiento para taller de autos, motos, camionetas y camiones (Node.js \+ Hostinger)

> Uso: pegar en Claude Code o guardar como `CLAUDE.md` en la raíz del proyecto.

---

# ROL

Actuá como un desarrollador full-stack senior especializado en Node.js y en sistemas de gestión para talleres mecánicos y flotas. Vas a construir desde cero una aplicación web completa de **gestión de mantenimiento para un taller multimarca que atiende autos, motos, camionetas (incluidas 4x4) y camiones**, lista para producción y para desplegar en **Hostinger (hosting de Node.js \+ base MySQL)**.

# CONTEXTO

- La app la usa un taller real en Argentina. Toda la interfaz va en español rioplatense y la moneda es ARS (con USD opcional para repuestos importados).  
- Atiende cuatro grandes **familias de vehículos**, cada una con sus particularidades:  
  - **Autos:** service por km/fecha, frenos, tren delantero, distribución, electricidad, inyección y aire acondicionado.  
  - **Motos:** cilindrada, kit de transmisión (cadena, piñón, corona), cubiertas, service por km y carburación o inyección.  
  - **Camionetas:** tracción 4x4 (caja transferencia, diferenciales, bujes), uso rural o de trabajo y carga.  
  - **Camiones:** odómetro **y** horas de motor, configuración de ejes, frenos neumáticos, quinta rueda, tacógrafo, acoplados y semirremolques, y **neumáticos por posición**.  
- Los clientes son **particulares** y **empresas con flota** (transportistas, distribuidoras, empresas de servicios, municipios, agro). Las flotas necesitan responsable de flota, aprobación de presupuestos, cuenta corriente y reportes de costo por vehículo.  
- Tiene que ser **adaptable**: tipos de vehículo, campos técnicos, planes de mantenimiento, checklists y servicios configurables desde el panel, sin tocar código. Un mismo sistema debe servir para un taller solo de motos, uno de autos o uno mixto con camiones.  
- Usuarios: dueño/administrador, recepción/administración, jefe de taller, mecánicos, responsable de flota (cliente empresa) y cliente particular (portal).

# STACK OBLIGATORIO (compatible con Hostinger)

- **Backend:** Node.js 20 LTS \+ Express. Un solo proceso que sirva la API y el frontend compilado.  
- **Base de datos:** MySQL/MariaDB con `mysql2` \+ **Knex** (migraciones y seeds). No uses Prisma ni nada que dependa de binarios nativos.  
- **Frontend:** React \+ Vite \+ TailwindCSS, compilado a `/client/dist` y servido como estático por Express (fallback a `index.html` para el routing del SPA). Debe ser PWA instalable en el celular.  
- **Auth:** JWT en cookie httpOnly \+ bcrypt. Roles: `admin`, `administracion`, `jefe_taller`, `mecanico`, `flota`, `cliente`.  
- **PDF:** generados en el servidor con `pdfkit` (sin Puppeteer ni Chromium).  
- **Archivos:** subida con `multer` a una carpeta `/uploads` configurable por `.env`. Las imágenes se comprimen en el cliente antes de subirlas.  
- **Config:** todo por `.env` (`PORT`, `DB_HOST`, `DB_USER`, `DB_PASS`, `DB_NAME`, `JWT_SECRET`, `APP_URL`, `SMTP_*`, `UPLOAD_DIR`). El servidor escucha en `process.env.PORT`.  
- Sin dependencias que requieran compilación nativa, Docker, Redis ni servicios externos obligatorios.

# MÓDULOS FUNCIONALES

## 1\. Dashboard

- Vehículos en taller por familia (auto/moto/camioneta/camión), órdenes por estado y órdenes urgentes (por ejemplo, un camión de flota parado).  
- Turnos del día, facturación del mes y stock bajo.  
- Mantenimientos vencidos o próximos (por km, horas o fecha) y **vencimientos de documentación** de los vehículos (VTV/RTO, oblea de GNC, seguro).  
- Gráficos: ingresos por mes y por familia de vehículo, servicios más realizados y horas por mecánico.

## 2\. Clientes

- **Particulares:** nombre, DNI/CUIT, teléfono, WhatsApp, email y dirección.  
- **Empresas/flotas:**  
  - Razón social, CUIT y condición frente al IVA.  
  - **Responsables de flota** con acceso al portal y límite de aprobación automática de presupuestos (monto configurable).  
  - Centros de costo o sucursales.  
- Ficha del cliente con sus vehículos, historial, cuenta corriente y saldo.

## 3\. Vehículos

- **Campos comunes:** familia y tipo (configurables), dominio/patente, marca, modelo, versión, año, VIN/chasis, número de motor, combustible (nafta, diésel, GNC, híbrido, eléctrico), color y titular.  
- **Campos específicos por familia** (configurables como campos personalizados):  
  - **Motos:** cilindrada, tipo (calle, enduro, scooter, cuatriciclo) y transmisión (cadena, correa, cardán).  
  - **Camionetas:** tracción (4x2/4x4), tipo de caja y equipamiento (enganche, cúpula, malacate).  
  - **Camiones:**  
    - Configuración de ejes, tipo de frenos y capacidad de carga.  
    - Horas de motor además del odómetro, y tacógrafo.  
    - **Unidades vinculadas** (acoplado o semirremolque) con su propio historial.  
- **GNC:** número de oblea, vencimiento de oblea y de prueba hidráulica de cilindros.  
- **Documentación con vencimiento:** VTV/RTO, seguro, oblea de GNC, RUTA/habilitaciones (camiones), con alertas.  
- **Neumáticos por posición** (sobre todo camiones y camionetas):  
  - Esquema visual de ejes con la posición de cada cubierta.  
  - Marca, medida, número de serie/DOT, profundidad del dibujo, recapados y rotaciones.  
  - Historial por cubierta.  
- **Historial clínico completo:** órdenes, repuestos usados, km/horas en cada ingreso, códigos de falla, fotos y documentos.

## 4\. Recepción e ingreso

- **Checklist configurable por familia:**  
  - Auto/camioneta: combustible, luces, cubiertas, rueda de auxilio, gato, matafuegos, daños en carrocería.  
  - Moto: cadena, frenos, cubiertas, casco o accesorios dejados.  
  - Camión: niveles, pérdidas de aire, luces, cubiertas por posición, quinta rueda, documentación a bordo.  
- **Diagrama de carrocería** para marcar golpes y rayones (silueta distinta por familia).  
- Lectura obligatoria de km y/o horas.  
- Fotos del vehículo.  
- Firma del cliente en pantalla (canvas) y PDF de constancia de ingreso.

## 5\. Órdenes de trabajo (núcleo del sistema)

- **Tipo de orden:** service/preventivo, reparación, diagnóstico, garantía, siniestro/aseguradora, auxilio o servicio a domicilio.  
- **Prioridad:** normal / alta / urgente.  
- Estados: `Recibido → En diagnóstico → Presupuestado → Aprobado → En reparación → Esperando repuestos → Control de calidad → Listo → Entregado`, y `Cancelado`. Los estados son renombrables.  
- Para cada orden registrar:  
  - Problema que reporta el cliente y diagnóstico técnico.  
  - **Códigos de falla OBD/DTC** leídos con el escáner (código, descripción, estado borrado/activo).  
  - Mecánico(s) asignado(s) y box/elevador o fosa (los camiones usan fosa o box grande).  
  - Líneas de **mano de obra** (horas × tarifa, con tarifa diferenciada por familia: moto, auto/camioneta, camión).  
  - Líneas de **repuestos** (descontados del stock).  
  - Líneas de **trabajos de terceros** (rectificación, tornería, electricidad, chapa y pintura, alineación).  
- **Kilometraje/horas de egreso** y recomendaciones para el próximo service.  
- Para siniestros: aseguradora, número de siniestro, franquicia y la parte que paga cada uno.  
- Registro de horas por mecánico (iniciar/pausar/finalizar).  
- Historial de cambios de estado con usuario y fecha.  
- PDF de la orden y del presupuesto con los datos del taller (logo configurable).

## 6\. Presupuestos

- Se crean desde la orden o sueltos.  
- Aprobación por parte del cliente mediante un link público con token (aprobar o rechazar ítem por ítem, sin login).  
- En flotas: aprobación automática debajo del límite configurado, o aprobación del responsable de flota.  
- Vencimiento configurable y versión del presupuesto si se modifica.

## 7\. Mantenimiento preventivo

- **Planes configurables por familia/marca/modelo.** Ejemplos:  
  - Auto: aceite y filtros cada 10.000 km o 12 meses; distribución cada 60.000 km; líquido de frenos cada 2 años.  
  - Moto: aceite cada 3.000–5.000 km; kit de transmisión por desgaste; válvulas según el manual.  
  - Camioneta 4x4: aceite de diferenciales y caja transferencia; revisión de tren delantero en uso rural.  
  - Camión: aceite de motor por km **u horas**; filtros de aire, combustible y secador de aire; engrase de chasis y quinta rueda; frenos y cubiertas.  
- Disparadores por **km, horas de motor o fecha** (el que ocurra primero).  
- Carga rápida de lecturas de km/horas (desde el taller, el portal del cliente o el responsable de flota) para recalcular vencimientos.  
- Listado de vencidos o próximos y aviso por WhatsApp (link `wa.me` con mensaje armado) o por email.  
- Alertas de **vencimiento de VTV, oblea de GNC y seguro**.

## 8\. Turnos / Agenda

- Calendario semanal y diario por box/elevador/fosa, configurable según qué vehículos entran en cada uno (por ejemplo, la fosa para camiones).  
- Duración estimada según el servicio.  
- Turnos online opcionales desde el portal.  
- Opción de convertir un turno en orden de trabajo.

## 9\. Inventario de repuestos

- Código interno, código original, **equivalencias**, descripción, marca y **compatibilidad por familia/marca/modelo**.  
- Ubicación, costo y precio (margen configurable, ARS o USD), stock actual y mínimo.  
- Categorías típicas: lubricantes (venta por litro o por envase), filtros, frenos, suspensión, transmisión, eléctrico, neumáticos.  
- Movimientos con trazabilidad (entradas, salidas por orden, ajustes).  
- Alerta de stock bajo.

## 10\. Proveedores y compras

- ABM de proveedores.  
- Órdenes de compra que, al recibirse, ingresan stock.  
- Pedido urgente vinculado a una orden en estado "Esperando repuestos".

## 11\. Caja y cobros

- Cobro con distintos medios (efectivo, transferencia, tarjeta con cuotas, cheque/e-cheq, cuenta corriente) y pagos parciales.  
- Cuenta corriente de empresas/flotas con vencimientos y **resumen mensual por flota** en PDF.  
- Cobro separado entre aseguradora y cliente en siniestros.  
- Cierre de caja diario.  
- Comprobante interno en PDF. La factura electrónica AFIP/ARCA queda fuera de alcance, pero dejá la estructura preparada para integrarla.

## 12\. Portal del cliente y de flota (activable)

- Link de seguimiento por orden (token) con estado, presupuesto y fotos.  
- **Cliente particular:** sus vehículos, historial, próximos services y turnos online.  
- **Responsable de flota:**  
  - Todos los vehículos de la empresa, con su estado actual.  
  - Aprobación de presupuestos y carga de km/horas.  
  - Vencimientos de documentación y reportes de costo.

## 13\. Reportes

- Facturación por período y por familia de vehículo.  
- Productividad por mecánico y rentabilidad por orden.  
- **Costo de mantenimiento por vehículo y por flota**, con costo por km o por hora de uso.  
- Fallas y códigos DTC más frecuentes por marca/modelo, repuestos y servicios más vendidos, y rendimiento de neumáticos (km por cubierta).  
- Clientes sin volver en X meses y vencimientos de documentación próximos.  
- Exportación a CSV/Excel.

## 14\. Configuración (lo que hace al sistema adaptable)

- Datos del taller (nombre, CUIT, logo, dirección, teléfono), IVA, monedas y tarifas de mano de obra por familia.  
- **Familias y tipos de vehículo activables** (un taller solo de motos desactiva el resto).  
- Campos personalizados por familia, siluetas para el diagrama de daños, checklists, catálogo de servicios con tiempos estándar, planes de mantenimiento, tipos de documentación con vencimiento, boxes/elevadores/fosas y estados de la orden.  
- Usuarios y permisos por rol.

# REQUISITOS NO FUNCIONALES

- **Mobile-first:** los mecánicos lo usan desde el celular o una tablet en el box. Botones grandes y carga rápida de fotos.  
- Búsqueda global rápida (patente, VIN, cliente, flota, número de orden, código de repuesto).  
- Validación con `zod` en el backend, manejo centralizado de errores y logs.  
- Seguridad: `helmet`, rate limit en el login, CORS configurado, queries parametrizadas y sanitización de archivos subidos.  
- Auditoría: tabla de logs con usuario, acción, entidad y fecha.  
- Paginación en todos los listados.  
- Código modular por dominio (`/server/modules/clientes`, `/vehiculos`, `/ordenes`, `/neumaticos`, etc.) con capa de rutas, controladores y servicios.

# ESTRUCTURA ESPERADA

```
/server        → Express, módulos, middlewares, db (knexfile, migrations, seeds)
/client        → React + Vite + Tailwind + PWA
/uploads       → archivos subidos (fuera de git)
package.json   → scripts: dev, build, start, migrate, seed
.env.example
README.md
```

- `npm run build` compila el frontend.  
- `npm start` levanta solo el servidor (lo que ejecuta Hostinger).  
- `npm run migrate` crea las tablas.  
- `npm run seed` carga datos demo realistas:  
  - 1 admin, 1 jefe de taller y 3 mecánicos.  
  - 10 clientes particulares y 2 empresas con flota (una transportista con camiones y semirremolques, una distribuidora con camionetas).  
  - 30 vehículos entre autos, motos, camionetas y camiones.  
  - Repuestos, planes de mantenimiento y órdenes en todos los estados, incluido un siniestro con aseguradora.

# FORMA DE TRABAJO (MUY IMPORTANTE)

Trabajá **por fases** y frená al final de cada una para que yo pruebe antes de seguir:

1. **Fase 1:** estructura del proyecto, configuración, modelo de datos completo (mostrámelo primero, con familias de vehículos, campos personalizados, unidades vinculadas, neumáticos y documentación bien resueltos), migraciones, auth y roles, layout base.  
2. **Fase 2:** clientes y flotas, vehículos con campos por familia, documentación, recepción con diagrama de daños y órdenes de trabajo con PDF.  
3. **Fase 3:** presupuestos con aprobación online (y por responsable de flota), inventario, proveedores y compras.  
4. **Fase 4:** mantenimiento preventivo por km/horas/fecha, vencimientos de documentación, neumáticos por posición, turnos y notificaciones (WhatsApp con link y email por SMTP).  
5. **Fase 5:** caja, cuentas corrientes y siniestros, reportes, portal del cliente y de flota, y configuración avanzada.  
6. **Fase 6:** pulido, seguridad, seeds demo y **README de deploy en Hostinger** paso a paso, que cubra:  
   - Crear la base MySQL en hPanel.  
   - Subir el proyecto (por GitHub o zip).  
   - Configurar las variables de entorno.  
   - Indicar el comando de build y el archivo de entrada.  
   - Correr las migraciones.  
   - Verificar que funcione.

Antes de empezar la Fase 1, hacé todas las preguntas que necesites sobre lo que no esté claro. Después de cada fase dame:

- Qué se hizo.  
- Cómo probarlo.  
- Qué queda pendiente.