# El Periquete — Sistema de gestión de kiosco

Aplicación web para inventario, precios, vencimientos, ganancias y cuentas
corrientes del Kiosco El Periquete.

## Estado actual

Desde el 13 de septiembre de 2026, la aplicación publicada usa **Supabase para
autenticación y datos**. El navegador ya no carga Firebase ni depende de
Firebase para iniciar sesión o trabajar.

- Producción: <https://kiosco-el-periquete67.vercel.app>
- Supabase: schema dedicado `kiosco` dentro del proyecto compartido.
- Hosting: Vercel.
- Frontend: HTML, CSS y JavaScript ES Modules, sin framework ni build.
- Configuración pública: `/api/config` entrega únicamente la URL y la
  publishable key de Supabase.

Firestore se conserva sin cambios como origen histórico y respaldo de
rollback. `firebase-admin` y los archivos de `firebase/` se usan solo desde
herramientas administrativas locales; no forman parte del sitio publicado.

## Inicio de sesión

La pantalla principal usa Supabase Auth con correo y contraseña. El usuario
activo del Kiosco tiene un perfil `admin` en `kiosco.usuarios` enlazado a su
UUID de Supabase.

Si no se recuerda la contraseña:

1. Escribir el correo en el login.
2. Presionar **Olvidé mi contraseña**.
3. Abrir el enlace recibido por email.
4. Elegir una contraseña nueva en `pages/restablecer-clave.html`.

La URL de producción del Kiosco está incluida en la lista de redirecciones
permitidas de Supabase Auth.

## Desarrollo y verificación

```powershell
npm install
npm run check
npm test
```

`npm run check` valida la sintaxis de los módulos JavaScript. `npm test` cubre
la configuración pública, el mapeo de datos, la selección segura del proyecto
Supabase y el corte de autenticación sin Firebase.

## Estructura principal

```text
index.html                 login
pages/                     pantallas privadas y recuperación de contraseña
js/services/               acceso a Supabase Auth y al schema kiosco
js/supabase/               creación del cliente Supabase
api/config.js              configuración pública para el navegador
supabase/migrations/       schema, RLS y migraciones del corte
scripts/                   backup, importación y rollback administrativos
tests/                     pruebas automatizadas
firebase/                  referencia histórica; no se carga en producción
```

## Seguridad y convivencia

El proyecto Supabase también contiene datos de Prode y Barbería. El Kiosco usa
su propio schema y políticas RLS que exigen una sesión Supabase válida y un
perfil activo en `kiosco.usuarios`. Las migraciones del Kiosco no mueven ni
renombran los objetos de los otros sistemas.

Nunca se debe exponer una `service_role`, una `sb_secret_` ni credenciales de
Firebase en el frontend o en Vercel. Para más detalle operativo y rollback,
consultar [MIGRACION_FIREBASE_SUPABASE.md](MIGRACION_FIREBASE_SUPABASE.md).
