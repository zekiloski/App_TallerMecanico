# Taller — Gestión de mantenimiento

App web para talleres de **autos, motos, camionetas y camiones**: órdenes de trabajo, flotas, mantenimiento preventivo, neumáticos, repuestos y caja.
Está hecha con Node.js, Express, MySQL/MariaDB y React, y se puede desplegar en **Hostinger**.

> Estado: **Fase 5 terminada**.
> - Fase 2: clientes y flotas, vehículos con campos por familia, documentación, recepción con diagrama de daños y firma, y órdenes de trabajo con PDF.
> - Fase 3: presupuestos con aprobación online por link (ítem por ítem), aprobación automática o por responsable de flota, inventario con equivalencias y compatibilidad, proveedores y compras.
> - Fase 4: mantenimiento preventivo por km, horas o fecha; vencimientos de documentación; neumáticos por posición; agenda de turnos por box; avisos por WhatsApp y email.
> - Fase 5: caja diaria con cierre, cobros con varios medios de pago y pagos parciales, cuentas corrientes con vencimientos y resumen mensual en PDF, siniestros (aseguradora y cliente por separado), comprobante interno en PDF, reportes exportables a Excel, gráficos en el tablero, portal de clientes y flotas con turnos online, link público de seguimiento de órdenes y editores de catálogos en Configuración.
> El modelo de datos está documentado en [docs/MODELO_DE_DATOS.md](docs/MODELO_DE_DATOS.md).

## Requisitos

- Node.js 20 o superior
- MySQL 8 o MariaDB 10.4 o superior. En Windows, lo más simple es usar **XAMPP**.

## Instalación local (Windows con XAMPP)

1. Instalá [XAMPP](https://www.apachefriends.org/es/download.html). Abrí el *XAMPP Control Panel* y tocá **Start** en **MySQL**.
2. Creá la base de datos. Tocá **Admin** al lado de MySQL para abrir phpMyAdmin, entrá a **Nueva**, escribí `taller`, elegí el cotejamiento `utf8mb4_unicode_ci` y tocá **Crear**.
3. En la carpeta del proyecto:

   ```bash
   npm install          # dependencias del servidor
   npm run build        # instala y compila el frontend
   npm run setup        # crea las tablas (migrate) y carga la configuración base (seed)
   ```

   El archivo `.env` ya viene listo para XAMPP: usuario `root`, sin contraseña, base `taller`. Si usás otros datos, editalo. Los valores posibles están en `.env.example`.

4. Para desarrollar, con recarga automática:

   ```bash
   npm run dev
   ```

   Abrí **http://localhost:5173**.

   Para probar como en producción, corré `npm start` y abrí **http://localhost:3000**.

### Al actualizar a una fase nueva

Corré `npm run migrate`: aplica solo las migraciones que faltan y no borra datos.

Por ejemplo, para pasar a la Fase 5 hay que correr `npm run migrate` (migración `009_fase5`) antes de abrir la Caja; si no, la app avisa que la base no está actualizada.

Después corré `npm run seed`. Agrega lo nuevo de cada fase, como los planes de mantenimiento de ejemplo de la Fase 4, y no pisa lo que ya cargaste.

## Email (avisos automáticos)

Sin configurar el email, la app funciona igual. Los avisos por WhatsApp abren el chat con el mensaje armado, y los emails se abren en tu programa de correo.

Para que la app mande los emails sola (con el PDF adjunto) y envíe los avisos automáticos diarios, completá en el `.env`:

```ini
SMTP_HOST=smtp.hostinger.com     # o smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true                 # true con el puerto 465, false con el 587
SMTP_USER=avisos@tudominio.com
SMTP_PASS=la-contraseña-del-correo
SMTP_FROM="Mi Taller <avisos@tudominio.com>"
```

- **Hostinger:** creá una casilla en *Correos electrónicos* y usá sus datos.
- **Gmail:** activá la verificación en dos pasos y generá una *contraseña de aplicación*. Esa va en `SMTP_PASS`, no tu contraseña normal.

Reiniciá la app. En **Configuración → Avisos a clientes** aparece "El envío de emails está configurado" y un botón para mandar un email de prueba. Ahí también activás los avisos automáticos y editás los textos de los mensajes.

## Usuarios iniciales

| Rol | Email | Contraseña |
|---|---|---|
| Administrador | admin@taller.demo | admin1234 |
| Recepción / Administración | recepcion@taller.demo | taller1234 |
| Jefe de taller | jefe@taller.demo | taller1234 |
| Mecánicos | matias@ / diego@ / julian@taller.demo | taller1234 |

**Cambiá estas contraseñas antes de usar el sistema en serio.** Se cambian desde *Mi cuenta* o desde *Usuarios y permisos*.

## Scripts

| Comando | Qué hace |
|---|---|
| `npm run dev` | Levanta la API (puerto 3000) y el frontend con Vite (puerto 5173) en modo desarrollo |
| `npm run build` | Compila el frontend en `client/dist` |
| `npm start` | Levanta solo el servidor, que sirve la API y el frontend compilado. Es lo que ejecuta Hostinger. |
| `npm run migrate` | Crea o actualiza las tablas |
| `npm run seed` | Carga la configuración base y los usuarios iniciales. No pisa datos existentes. |
| `npm run setup` | Corre `migrate` y después `seed` |
| `npm run migrate:rollback` | Borra todas las tablas (**cuidado**) |

## Estructura

```
server/
  config/        env y permisos por rol
  db/            knexfile, migraciones, seeds
  middlewares/   auth (JWT en cookie), validación zod, errores
  modules/       un módulo por dominio (rutas + servicio)
  utils/         logger, auditoría, paginación, PDF, totales
shared/          siluetas del diagrama de daños (las usan el frontend y los PDF)
client/          React + Vite + Tailwind + PWA
uploads/         archivos subidos (no se versiona)
docs/            modelo de datos
```

## Deploy en Hostinger

La guía paso a paso se escribe en la **Fase 6**. Para referencia:

- Comando de build: `npm run build`
- Archivo de entrada: `server/index.js`
- Variables de entorno: las mismas de `.env.example`, con `NODE_ENV=production` y un `JWT_SECRET` largo y aleatorio.
