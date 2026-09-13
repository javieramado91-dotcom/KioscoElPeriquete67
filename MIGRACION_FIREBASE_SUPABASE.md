# Migración de Kiosco El Periquete a Supabase

## Resultado

La migración quedó completada el 13 de septiembre de 2026.

- Supabase Auth administra el login, la sesión y la recuperación de contraseña.
- PostgreSQL/Supabase almacena todos los datos del Kiosco en el schema `kiosco`.
- El frontend publicado no importa ni ejecuta SDKs de Firebase.
- Firestore conserva sus seis colecciones sin modificaciones como respaldo
  histórico y posible origen de rollback.
- Prode y Barbería permanecen en sus objetos existentes del proyecto Supabase
  compartido; no se movieron ni renombraron.

## Datos verificados

La importación de producción fue comparada por conteo, ID y valores:

| Tabla | Filas |
|---|---:|
| `usuarios` | 1 |
| `ganancias` | 103 |
| `productos` | 1 |
| `clientes` | 2 |
| `movimientos` | 0 |
| `notas` | 0 |

El perfil activo de `javieramado91@gmail.com` está enlazado al usuario de
Supabase Auth `7996f918-1269-41ed-a213-22c3c8241198`. Los campos `creado_por`
fueron migrados al mismo UUID. No quedaron UID de Firebase en las filas activas
del Kiosco.

## Arquitectura final

- `js/supabase/supabase-config.js` crea el cliente y mantiene la sesión
  Supabase.
- `js/services/auth.service.js` usa `signInWithPassword`, `signOut`,
  `onAuthStateChange`, `resetPasswordForEmail` y `updateUser`.
- Los servicios de negocio consultan el schema `kiosco` mediante la Data API.
- `api/config.js` entrega al navegador solo la URL y la publishable key.
- Las políticas RLS exigen un JWT emitido por el proyecto Supabase de
  producción y un perfil activo en `kiosco.usuarios`.
- Las guardas globales y políticas creadas para aceptar tokens de Firebase
  fueron retiradas en la migración final.

Migraciones finales:

- `20260913034534_kiosco_supabase_auth_cutover.sql`: enlaza el usuario y cambia
  la autorización a Supabase Auth.
- `20260913035418_kiosco_remove_firebase_auth_guards.sql`: elimina las guardas
  de Firebase y conserva RLS en las seis tablas.

## Recuperación de contraseña

El login permite solicitar un enlace de Supabase. La URL
`https://kiosco-el-periquete67.vercel.app/**` está autorizada en Authentication
→ URL Configuration. El enlace vuelve a `pages/restablecer-clave.html`, donde
el usuario elige la nueva clave.

No se automatiza ni se almacena la contraseña del usuario. La elección y el
envío de una contraseña nueva siempre los realiza la persona en el navegador.

## Backups y herramientas heredadas

El último snapshot de Firestore se exportó sin modificar el origen:

```text
C:\Users\pcjav\AppData\Local\Temp\kiosco-firestore-2026-09-13T01-42-40.945Z.json
```

El backup físico de Supabase figuraba `COMPLETED` con fecha
2026-09-12T11:39:17Z. La restauración y el rollback completo todavía deben
ensayarse en un entorno aislado antes de confiar en ellos para una emergencia.

Los scripts `firestore:export`, `firestore:import`, `firestore:rollback` y
`firebase:claims` son herramientas administrativas heredadas. Por eso
`firebase-admin` permanece como dependencia de desarrollo, pero no se sirve al
navegador ni se usa durante la operación normal.

Nunca guardar en Git, Vercel o el frontend:

- `SUPABASE_SERVICE_ROLE_KEY`
- claves `sb_secret_`
- credenciales de Firebase Admin
- contraseñas de usuarios

## Verificación

Antes de publicar:

```powershell
npm run check
npm test
git diff --check
```

Además se debe verificar en producción:

- `/api/config` responde sin exponer claves privilegiadas.
- los archivos de login contienen Supabase Auth y no importan Firebase.
- la pantalla ofrece **Olvidé mi contraseña**.
- inventario, precios, vencimientos, ganancias, cuentas y estadísticas cargan
  con el usuario real.

## Rollback

No volver el frontend a Firebase sin sincronizar primero las escrituras nuevas.
Un rollback correcto requiere:

1. detener temporalmente las escrituras;
2. exportar ambos lados;
3. ejecutar `npm run firestore:rollback` en modo dry-run;
4. revisar conteos e IDs;
5. obtener aprobación explícita antes de usar `--apply`;
6. verificar Firestore y recién entonces volver a publicar el cliente antiguo.

`--delete-missing` no debe utilizarse sin una revisión y autorización separadas.

## Pendientes no bloqueantes

- Probar una restauración del backup en un entorno aislado.
- Guardar una copia duradera del snapshot que hoy está en la carpeta temporal.
- Eliminar la rama de staging cuando deje de ser necesaria para Previews; al
  momento de la migración tenía un costo informado de US$0,01344/h.
