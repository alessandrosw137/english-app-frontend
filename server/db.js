const { Pool } = require('pg');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config();

// URLs oficiales de la base de datos Render
const RENDER_INTERNAL_URL =
  'postgresql://english_app_r0ka_user:gpIJ8uplBBX4BoFTg7kjJ6fcMIdoOxfS@dpg-db8rh2ss728c73aqmsc0-a/english_app_r0ka';
const RENDER_EXTERNAL_URL =
  'postgresql://english_app_r0ka_user:gpIJ8uplBBX4BoFTg7kjJ6fcMIdoOxfS@dpg-db8rh2ss728c73aqmsc0-a.oregon-postgres.render.com/english_app_r0ka';

/**
 * Determina dinámicamente la URL de conexión según el entorno:
 * - Render (Producción): Internal Database URL
 * - Desarrollo Local: External Database URL
 */
function getDatabaseUrl() {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }
  const isProduction = Boolean(
    process.env.RENDER ||
    process.env.NODE_ENV === 'production' ||
    process.env.IS_PRODUCTION
  );
  if (isProduction && process.env.INTERNAL_DATABASE_URL) {
    return process.env.INTERNAL_DATABASE_URL;
  }
  return isProduction ? RENDER_INTERNAL_URL : RENDER_EXTERNAL_URL;
}

const isRenderEnvironment = Boolean(
  process.env.RENDER ||
  process.env.NODE_ENV === 'production' ||
  process.env.IS_PRODUCTION
);
const connectionString = getDatabaseUrl();

console.log(`🔌 [PostgreSQL Render] Modo detectado: ${isRenderEnvironment ? 'Producción (Render Internal)' : 'Desarrollo Local (Render External)'}`);

// Configuración del Pool con SSL obligatorio
const pool = new Pool({
  connectionString,
  ssl: {
    rejectUnauthorized: false
  },
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 10000
});

pool.on('error', (err) => {
  console.error('❌ [PostgreSQL Render] Error inesperado en el pool:', err.message);
});

/**
 * Inicializa automáticamente el esquema y las tablas en PostgreSQL Render
 */
async function initializeDatabase() {
  console.log('🔄 [PostgreSQL Render] Iniciando verificación y creación de tablas...');
  const client = await pool.connect();

  try {
    // 1. Consulta de prueba inicial
    const testRes = await client.query('SELECT NOW() as now, current_database() as db');
    const currentDb = testRes.rows[0].db || 'english_app_r0ka';
    console.log(`[PostgreSQL Render] Conexión establecida con éxito a ${currentDb}`);

    // 2. DDL: Creación y verificación de tablas requeridas
    const ddl = `
      -- 1. Tabla de Usuarios (Esquema Oficial Central)
      CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          game_id VARCHAR(32) UNIQUE NOT NULL,
          username VARCHAR(100) NOT NULL,
          email VARCHAR(255) UNIQUE NOT NULL,
          password VARCHAR(255),
          role VARCHAR(20) DEFAULT 'user',
          rank VARCHAR(50) DEFAULT 'Bronce',
          exp INT DEFAULT 0,
          streak_days INT DEFAULT 1,
          provider VARCHAR(50) DEFAULT 'local',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- Migraciones seguras para compatibilidad si la tabla users ya existía en Render
      ALTER TABLE users ADD COLUMN IF NOT EXISTS game_id VARCHAR(32);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS password VARCHAR(255);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash VARCHAR(255);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(20) DEFAULT 'user';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS rank VARCHAR(50) DEFAULT 'Bronce';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS exp INT DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS streak_days INT DEFAULT 1;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS provider VARCHAR(50) DEFAULT 'local';
      ALTER TABLE users ADD COLUMN IF NOT EXISTS google_id VARCHAR(255);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS onboarding_status VARCHAR(32);
      ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP;

      -- Garantizar que password y password_hash permitan nulos para OAuth o hashes
      ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
      ALTER TABLE users ALTER COLUMN password DROP NOT NULL;

      -- Asignar game_id a cualquier usuario existente que no lo posea
      UPDATE users SET game_id = 'MENG-' || LPAD(id::text, 4, '0') WHERE game_id IS NULL OR game_id = '';
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_game_id ON users(game_id);

      -- Sincronizar contraseñas únicamente cuando exista un hash bcrypt válido (sin propagar texto plano)
      UPDATE users SET password = password_hash WHERE password_hash LIKE '$2%' AND (password IS NULL OR password NOT LIKE '$2%');
      UPDATE users SET password_hash = password WHERE password LIKE '$2%' AND (password_hash IS NULL OR password_hash NOT LIKE '$2%');

      -- 2. Tabla de Estadísticas de Usuario (Retrocompatibilidad)
      CREATE TABLE IF NOT EXISTS user_stats (
          user_id INT REFERENCES users(id) ON DELETE CASCADE,
          exp INT DEFAULT 0,
          rank VARCHAR(50) DEFAULT 'Bronce',
          streak_days INT DEFAULT 1,
          updated_at TIMESTAMP DEFAULT NOW()
      );

      ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS level INT DEFAULT 1;
      ALTER TABLE user_stats ADD COLUMN IF NOT EXISTS last_login TIMESTAMP DEFAULT NOW();

      -- Sincronizar stats conservando siempre el mayor EXP real entre users y user_stats
      UPDATE users u
      SET exp = GREATEST(COALESCE(u.exp, 0), COALESCE(s.exp, 0)),
          rank = CASE WHEN COALESCE(s.exp, 0) > COALESCE(u.exp, 0) THEN COALESCE(s.rank, u.rank, 'Bronce') ELSE COALESCE(u.rank, s.rank, 'Bronce') END,
          streak_days = GREATEST(COALESCE(u.streak_days, 1), COALESCE(s.streak_days, 1))
      FROM user_stats s
      WHERE u.id = s.user_id;

      UPDATE user_stats s
      SET exp = GREATEST(COALESCE(s.exp, 0), COALESCE(u.exp, 0)),
          streak_days = GREATEST(COALESCE(u.streak_days, 1), COALESCE(s.streak_days, 1))
      FROM users u
      WHERE u.id = s.user_id AND (COALESCE(u.exp, 0) > COALESCE(s.exp, 0) OR COALESCE(u.streak_days, 1) > COALESCE(s.streak_days, 1));

      -- 3. Tabla de Progreso por Módulos
      CREATE TABLE IF NOT EXISTS module_progress (
          id SERIAL PRIMARY KEY,
          user_id INT REFERENCES users(id) ON DELETE CASCADE,
          module_key VARCHAR(100),
          level INT DEFAULT 1,
          completed BOOLEAN DEFAULT FALSE
      );

      ALTER TABLE module_progress ADD COLUMN IF NOT EXISTS module_id VARCHAR(100);
      ALTER TABLE module_progress ADD COLUMN IF NOT EXISTS current_level INT DEFAULT 1;
      ALTER TABLE module_progress ADD COLUMN IF NOT EXISTS completed_nodes JSONB DEFAULT '[]'::jsonb;
      ALTER TABLE module_progress ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW();

      -- 4. Tabla de Historial TOEFL
      CREATE TABLE IF NOT EXISTS toefl_history (
          id SERIAL PRIMARY KEY,
          user_id INT REFERENCES users(id) ON DELETE CASCADE,
          score INT NOT NULL,
          total_questions INT NOT NULL,
          exam_type VARCHAR(100) DEFAULT 'Sentence Completion',
          completed_at TIMESTAMP DEFAULT NOW()
      );

      -- 5. Tabla de Feedbacks / Comentarios Anti-Spam
      
      -- 6. Tabla de Mascotas (MasterPet Sanctuary)
      CREATE TABLE IF NOT EXISTS user_pets (
          id VARCHAR(64) PRIMARY KEY,
          user_id INT REFERENCES users(id) ON DELETE CASCADE,
          username VARCHAR(100),
          species VARCHAR(50) NOT NULL,
          name VARCHAR(100) NOT NULL,
          data JSONB NOT NULL DEFAULT '{}'::jsonb,
          co_parent_user_id INT REFERENCES users(id) ON DELETE SET NULL,
          co_parent_username VARCHAR(100),
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_user_pets_username ON user_pets(username);
      CREATE INDEX IF NOT EXISTS idx_user_pets_user_id ON user_pets(user_id);
      CREATE INDEX IF NOT EXISTS idx_user_pets_coparent ON user_pets(co_parent_username);

      -- 7. Tabla de Perfiles Sociales
      CREATE TABLE IF NOT EXISTS user_social_profiles (
          id SERIAL PRIMARY KEY,
          user_id INT UNIQUE REFERENCES users(id) ON DELETE CASCADE,
          username VARCHAR(100) UNIQUE,
          bio TEXT DEFAULT '',
          location VARCHAR(150) DEFAULT '',
          relationship VARCHAR(150) DEFAULT '',
          cover_photo TEXT DEFAULT '',
          avatar_type VARCHAR(50) DEFAULT 'emoji',
          avatar_emoji VARCHAR(30) DEFAULT '🦊',
          avatar_custom_url TEXT DEFAULT '',
          hobbies JSONB DEFAULT '[]'::jsonb,
          social_links JSONB DEFAULT '{}'::jsonb,
          blocked_users JSONB DEFAULT '[]'::jsonb,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      ALTER TABLE user_social_profiles ADD COLUMN IF NOT EXISTS blocked_users JSONB DEFAULT '[]'::jsonb;
      CREATE INDEX IF NOT EXISTS idx_user_social_profiles_username ON user_social_profiles(username);

      -- 7.1 Tabla de Usuarios Bloqueados (Moderación UGC Google Play)
      CREATE TABLE IF NOT EXISTS user_blocked_users (
          id SERIAL PRIMARY KEY,
          blocker_user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          blocked_user_id INT REFERENCES users(id) ON DELETE CASCADE,
          blocked_username VARCHAR(100) NOT NULL,
          blocked_game_id VARCHAR(32) DEFAULT '',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          UNIQUE (blocker_user_id, blocked_username)
      );
      CREATE INDEX IF NOT EXISTS idx_user_blocked_blocker ON user_blocked_users(blocker_user_id);

      -- 7.2 Tabla de Reportes de Contenido / Usuarios en Chat (Moderación UGC Google Play)
      CREATE TABLE IF NOT EXISTS social_reports (
          id VARCHAR(64) PRIMARY KEY,
          reporter_user_id INT REFERENCES users(id) ON DELETE SET NULL,
          reporter_username VARCHAR(100) NOT NULL,
          reported_user_id INT REFERENCES users(id) ON DELETE SET NULL,
          reported_username VARCHAR(100) NOT NULL,
          reported_game_id VARCHAR(32) DEFAULT '',
          message_id VARCHAR(96) DEFAULT '',
          message_excerpt TEXT DEFAULT '',
          reason VARCHAR(40) NOT NULL,
          details TEXT DEFAULT '',
          status VARCHAR(24) DEFAULT 'pending',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_social_reports_created ON social_reports(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_social_reports_reported ON social_reports(reported_username);

      -- 8. Tabla Persistente de Grupos Co-Op (Crianza Compartida entre Dispositivos)
      CREATE TABLE IF NOT EXISTS coop_groups (
          id VARCHAR(64) PRIMARY KEY,
          code VARCHAR(32) UNIQUE NOT NULL,
          name VARCHAR(150) NOT NULL,
          type VARCHAR(20) DEFAULT 'squad',
          max_members INT DEFAULT 4,
          owner_user_id INT REFERENCES users(id) ON DELETE CASCADE,
          owner_username VARCHAR(100) NOT NULL,
          pet_name VARCHAR(100) DEFAULT 'Mascota',
          pet_species VARCHAR(50) DEFAULT 'fox',
          total_exp_pool INT DEFAULT 0,
          members JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_coop_groups_code ON coop_groups(code);
      CREATE INDEX IF NOT EXISTS idx_coop_groups_owner ON coop_groups(owner_user_id);

      -- 9. Tabla de Reportes de Fallos / Crashes
      CREATE TABLE IF NOT EXISTS bug_reports (
          id VARCHAR(64) PRIMARY KEY,
          user_id INT REFERENCES users(id) ON DELETE SET NULL,
          email VARCHAR(255),
          module VARCHAR(100) DEFAULT 'General',
          description TEXT NOT NULL,
          user_agent TEXT DEFAULT '',
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_bug_reports_created ON bug_reports(created_at DESC);

      -- 10. Tabla de Salas Multijugador Jest 3D
      CREATE TABLE IF NOT EXISTS jest_rooms (
          room_code VARCHAR(32) PRIMARY KEY,
          host_user_id INT REFERENCES users(id) ON DELETE SET NULL,
          topic VARCHAR(100),
          friend_id VARCHAR(64),
          friend_name VARCHAR(100),
          state JSONB NOT NULL DEFAULT '{}'::jsonb,
          updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );

      -- 11. Registro de Idempotencia para Eventos de Sincronización Offline/Online
      CREATE TABLE IF NOT EXISTS processed_sync_events (
          sync_id VARCHAR(96) PRIMARY KEY,
          user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
      );
      CREATE INDEX IF NOT EXISTS idx_processed_sync_user ON processed_sync_events(user_id, created_at DESC);
      DELETE FROM processed_sync_events WHERE created_at < NOW() - INTERVAL '30 days';

      CREATE TABLE IF NOT EXISTS feedbacks (
          id SERIAL PRIMARY KEY,
          user_id INT REFERENCES users(id) ON DELETE SET NULL,
          user_email VARCHAR(150),
          username VARCHAR(100),
          feedback_text TEXT NOT NULL,
          created_at TIMESTAMP DEFAULT NOW()
      );

      -- Sincronizar campos si module_key o module_id están vacíos
      UPDATE module_progress
      SET module_id = COALESCE(module_id, module_key),
          module_key = COALESCE(module_key, module_id),
          current_level = COALESCE(current_level, level),
          level = COALESCE(level, current_level);

      -- Garantizar restricciones y llaves primarias consistentes
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'users'::regclass AND contype = 'p'
        ) THEN
          ALTER TABLE users ADD PRIMARY KEY (id);
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'user_stats'::regclass AND contype = 'p'
        ) THEN
          ALTER TABLE user_stats ADD PRIMARY KEY (user_id);
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'module_progress'::regclass AND contype = 'p'
        ) THEN
          ALTER TABLE module_progress ADD PRIMARY KEY (id);
        END IF;

        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conrelid = 'module_progress'::regclass AND conname = 'uq_user_module'
        ) THEN
          BEGIN
            ALTER TABLE module_progress ADD CONSTRAINT uq_user_module UNIQUE (user_id, module_id);
          EXCEPTION WHEN OTHERS THEN
            NULL;
          END;
        END IF;
      END
      $$;

      -- Índices para optimizar rendimiento de consultas
      CREATE INDEX IF NOT EXISTS idx_users_username ON users(username);
      CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
      CREATE INDEX IF NOT EXISTS idx_user_stats_user_id ON user_stats(user_id);
      CREATE INDEX IF NOT EXISTS idx_module_progress_user_mod ON module_progress(user_id, module_id);
      CREATE INDEX IF NOT EXISTS idx_module_progress_updated ON module_progress(updated_at DESC);
      CREATE INDEX IF NOT EXISTS idx_toefl_history_user_id ON toefl_history(user_id);
      CREATE INDEX IF NOT EXISTS idx_toefl_history_completed ON toefl_history(completed_at DESC);
    `;

    await client.query(ddl);

    const bcrypt = require('bcryptjs');

    // 3. Crear o verificar usuario administrador principal ('admin' / 'admin@antigravity.com' / 'Admin2026!Master')
    const checkMainAdmin = await client.query(
      'SELECT id, role, password_hash, password FROM users WHERE username = $1 OR email = $2',
      ['admin', 'admin@antigravity.com']
    );

    if (checkMainAdmin.rows.length === 0) {
      const mainHash = await bcrypt.hash('Admin2026!Master', 10);
      const insertAdminRes = await client.query(
        `INSERT INTO users (game_id, username, email, password, password_hash, role, exp, rank, streak_days, provider)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        ['MENG-0001', 'admin', 'admin@antigravity.com', mainHash, mainHash, 'admin', 1250, 'Diamante', 14, 'local']
      );
      const adminId = insertAdminRes.rows[0].id;
      await client.query(
        `INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login)
         VALUES ($1, 1250, 5, 'Diamante', 14, NOW())
         ON CONFLICT (user_id) DO UPDATE SET exp = GREATEST(user_stats.exp, 1250), rank = 'Diamante'`,
        [adminId]
      );
      console.log('👑 [PostgreSQL Render] Usuario administrador principal creado: "admin" (admin@antigravity.com).');
    } else {
      const existingAdmin = checkMainAdmin.rows[0];
      const matchPass = await bcrypt.compare('Admin2026!Master', existingAdmin.password_hash || existingAdmin.password || '');
      if (existingAdmin.role !== 'admin' || !matchPass) {
        const newHash = await bcrypt.hash('Admin2026!Master', 10);
        await client.query(
          "UPDATE users SET role = 'admin', password = $1, password_hash = $1 WHERE id = $2",
          [newHash, existingAdmin.id]
        );
      }
    }

    // 3.1 Crear o verificar usuario administrador desarrollador
    const devUser = 'Wilberth Alessandro Molina Cutz';
    const checkDev = await client.query('SELECT id, role FROM users WHERE username = $1', [devUser]);
    if (checkDev.rows.length === 0) {
      const hash = await bcrypt.hash('master-admin-2026', 10);
      const devEmail = 'wilberth.admin@englishapp.com';
      const insertDevRes = await client.query(
        `INSERT INTO users (game_id, username, email, password, password_hash, role, exp, rank, streak_days, provider)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        ['MENG-0002', devUser, devEmail, hash, hash, 'admin', 1250, 'Diamante', 14, 'local']
      );
      const devId = insertDevRes.rows[0].id;
      await client.query(
        "INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login) VALUES ($1, 1250, 5, 'Diamante', 14, NOW()) ON CONFLICT (user_id) DO NOTHING",
        [devId]
      );
      console.log(`👑 [PostgreSQL Render] Usuario desarrollador creado: "${devUser}".`);
    } else if (checkDev.rows[0].role !== 'admin') {
      await client.query("UPDATE users SET role = 'admin' WHERE id = $1", [checkDev.rows[0].id]);
    }

    // 3.2 Crear o verificar cuenta Demo / Revisor para Google Play Console ('reviewer@mastereng.com')
    // Acceso completo a aprendizaje, 3D, música, tutor IA y chats, SIN privilegios de administrador
    const reviewerEmail = 'reviewer@mastereng.com';
    const reviewerUsername = 'GooglePlayReviewer';
    const reviewerPass = process.env.PLAY_REVIEWER_PASSWORD || 'PlayReview2026!Demo';
    const checkReviewer = await client.query(
      'SELECT id, role FROM users WHERE LOWER(email) = LOWER($1) OR LOWER(username) = LOWER($2)',
      [reviewerEmail, reviewerUsername]
    );

    let reviewerId = null;
    if (checkReviewer.rows.length === 0) {
      const revHash = await bcrypt.hash(reviewerPass, 10);
      const insertRevRes = await client.query(
        `INSERT INTO users (game_id, username, email, password, password_hash, role, exp, rank, streak_days, provider)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING id`,
        ['MENG-9001', reviewerUsername, reviewerEmail, revHash, revHash, 'reviewer', 850, 'Oro', 7, 'local']
      );
      reviewerId = insertRevRes.rows[0].id;
      console.log('🧪 [PostgreSQL Render] Cuenta Revisor Google Play creada: "reviewer@mastereng.com" (rol: reviewer).');
    } else {
      reviewerId = checkReviewer.rows[0].id;
      if (checkReviewer.rows[0].role !== 'reviewer') {
        await client.query("UPDATE users SET role = 'reviewer' WHERE id = $1", [reviewerId]);
      }
    }

    if (reviewerId) {
      await client.query(
        `INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login)
         VALUES ($1, 850, 4, 'Oro', 7, NOW())
         ON CONFLICT (user_id) DO UPDATE SET exp = GREATEST(user_stats.exp, 850)`,
        [reviewerId]
      );
      await client.query(
        `INSERT INTO user_social_profiles (user_id, username, bio, location, avatar_type, avatar_emoji, hobbies)
         VALUES ($1, $2, $3, $4, 'emoji', '🎓', '["English Practice", "Music Studio", "3D Worlds"]'::jsonb)
         ON CONFLICT (user_id) DO NOTHING`,
        [reviewerId, reviewerUsername, 'Cuenta de evaluación para revisión de funcionalidades de MasterENG.', 'Review Lab']
      );
      const sampleModules = [
        ['grammar_path', 3, '["node_1","node_2","node_3"]'],
        ['phrasal_verbs', 2, '["node_1","node_2"]'],
        ['everyday_actions', 2, '["node_1","node_2"]']
      ];
      for (const [modId, lvl, nodesJson] of sampleModules) {
        await client.query(
          `INSERT INTO module_progress (user_id, module_key, module_id, level, current_level, completed_nodes, completed)
           VALUES ($1, $2, $2, $3, $3, $4::jsonb, false)
           ON CONFLICT (user_id, module_id) DO NOTHING`,
          [reviewerId, modId, lvl, nodesJson]
        );
      }
    }

    console.log('✅ [PostgreSQL Render] Tablas e índices inicializados correctamente.');
    return true;
  } catch (err) {
    console.error('❌ [PostgreSQL Render] Error durante la inicialización:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

// Ejecución directa si se invoca con `node db.js`
if (require.main === module) {
  initializeDatabase()
    .then(() => {
      console.log('🚀 [PostgreSQL Render] Proceso de inicialización finalizado.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ [PostgreSQL Render] Fallo en la inicialización:', err.message);
      process.exit(1);
    });
}

module.exports = {
  pool,
  initializeDatabase,
  getDatabaseUrl,
  RENDER_INTERNAL_URL,
  RENDER_EXTERNAL_URL
};
