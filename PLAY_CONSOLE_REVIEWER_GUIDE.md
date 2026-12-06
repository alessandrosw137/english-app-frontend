# MasterENG — Guía de Acceso para Revisores de Google Play Console

## 1. Credenciales de Cuenta Demo (`reviewer`)

Utiliza estas credenciales en **Google Play Console → Política de la app → Acceso a aplicaciones (App access)**:

| Campo | Valor |
| :--- | :--- |
| **Correo electrónico** | `reviewer@mastereng.com` |
| **Usuario** | `GooglePlayReviewer` |
| **Contraseña** | `PlayReview2026!Demo` |
| **ID de Jugador (Social Hub)** | `MENG-9001` |
| **Rol en Base de Datos** | `reviewer` |
| **Progreso precargado** | `850 EXP` · Rango `Oro` · Nivel `4` · Racha `7 días` · 3 módulos iniciados |

> **Nota de seguridad:** La contraseña por defecto puede sobreescribirse en producción mediante la variable de entorno `PLAY_REVIEWER_PASSWORD` antes de ejecutar la inicialización de base de datos.

---

## 2. Activación / Seed en Base de Datos

La cuenta `GooglePlayReviewer` se crea y verifica de forma idempotente automáticamente al arrancar el servidor (`initializeDatabase()` en `server/db.js`), o manualmente ejecutando:

```bash
node server/init-db.js
```

---

## 3. Alcance de Permisos del Rol `reviewer`

- **Acceso completo habilitado:**
  - Ruta de Aprendizaje (`view-path`, progreso en `grammar_path`, `phrasal_verbs`, `everyday_actions`)
  - Estudio Musical / Karaoke (`view-music`)
  - Mundos 3D interactivos (`view-worldtour`)
  - Tutor IA (`/api/ai-tutor`)
  - Perfil Social (`/api/profile/*`) y Mascotas (`/api/pets*`)
  - MasterENG Social & Couples Hub (búsqueda de usuarios, chats, reportes y bloqueos)
- **Bloqueos de seguridad activos:**
  - `isCurrentUserAdmin()` en `js/app.js` retorna `false` para `role === 'reviewer'` y `reviewer@mastereng.com`, ocultando el Panel de Administrador.
  - El middleware `requireAdmin` en `server/server.js` exige estrictamente `role === 'admin'` + whitelist de IP/dispositivo maestro, devolviendo `403` si un `reviewer` intenta acceder a `/api/admin/*`, `/api/users`, `/api/reports`, `/api/admin/social-reports` o eliminar/modificar roles de otros usuarios.

---

## 4. Controles de Moderación UGC en Social Hub (`js/social_chat.js`)

1. **Aviso de Normas de Convivencia:** Se muestra automáticamente la primera vez que el usuario entra al Hub Social (`waGuidelinesModal`).
2. **Reportar Usuario o Mensaje (`POST /api/social/report`):**
   - Disponible desde la cabecera del chat (`🚩 Reportar`), el perfil del contacto (`👤`) y cada burbuja de mensaje recibido (`🚩`).
   - Permite elegir motivo (`spam`, `harassment`, `inappropriate`, `other`), añadir detalles y bloquear opcionalmente en el mismo paso. Se almacena en la tabla `social_reports` con marca de tiempo, ID del reportante e ID/usuario reportado.
3. **Bloquear y Desbloquear Usuarios (`POST /api/social/block`, `GET /api/social/blocked`, `DELETE /api/social/block/:target`):**
   - Bloquear oculta inmediatamente la conversación y mensajes, impide enviar/recibir mensajes y excluye al usuario de `GET /api/users/directory` y del buscador local.
   - Los bloqueos se guardan en `user_blocked_users` y se sincronizan en `user_social_profiles.blocked_users`.
   - Desde **⚙️ Ajustes** en el Hub Social se puede consultar la lista de bloqueados y desbloquear en cualquier momento.
