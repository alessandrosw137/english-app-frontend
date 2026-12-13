const express = require('express');
const cors = require('cors');
const http = require('http');
const crypto = require('crypto');
const dns = require('dns').promises;
const { WebSocketServer, WebSocket } = require('ws');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
require('dotenv').config();

let jwt = null;
try {
  jwt = require('jsonwebtoken');
} catch (_) {
  jwt = null;
}

let ytSearch = null;
try {
  ytSearch = require('yt-search');
} catch (_) {
  ytSearch = null;
}

const { pool, initializeDatabase, getDatabaseUrl } = require('./db');

// Almacenamiento volátil de respaldo para MasterPet y Perfil Social
const inMemoryPets = new Map();
const inMemoryProfiles = new Map();
const inMemoryCoopGroups = new Map();

const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
if (!process.env.JWT_SECRET) {
  console.warn('⚠️ [SECURITY] JWT_SECRET no definido en el entorno; usando secreto efímero generado en memoria.');
}
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

pool.on('error', (err) => {
  console.error('❌ [PG-POOL] Error inesperado en el pool de clientes PostgreSQL:', err.message);
});

// Resiliencia a nivel de proceso para evitar que errores asíncronos tiren Node.js
process.on('unhandledRejection', (reason) => {
  console.error('⚠️ [PROCESS] Promesa rechazada no manejada capturada:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('⚠️ [PROCESS] Excepción no capturada controlada:', err.message);
});

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// ========================================================
// FIREWALL DE APLICACIÓN (WAF), HEADERS DE SEGURIDAD Y RATE LIMITER
// ========================================================
const ALLOWED_CORS_ORIGINS = new Set([
  'https://english-app-frontend-3j9w.onrender.com',
  'https://appassets.androidplatform.net',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  ...(process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean)
    : [])
]);

function isOriginAllowed(origin) {
  if (!origin) return true; // Peticiones nativas / mismo origen / Android WebView sin Origin
  if (ALLOWED_CORS_ORIGINS.has(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(origin) && origin.includes('english-app-frontend')) return true;
  return false;
}

// 1. Cabeceras de seguridad HTTP estrictas
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), payment=(), usb=(), microphone=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains; preload');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self' https://english-app-frontend-3j9w.onrender.com",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://cdn.tailwindcss.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com https://accounts.google.com https://apis.google.com https://www.youtube.com https://s.ytimg.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com https://cdnjs.cloudflare.com",
      "font-src 'self' data: https://fonts.gstatic.com https://cdnjs.cloudflare.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https://english-app-frontend-3j9w.onrender.com https://*.googlevideo.com",
      "connect-src 'self' blob: https://english-app-frontend-3j9w.onrender.com wss://english-app-frontend-3j9w.onrender.com https://accounts.google.com https://oauth2.googleapis.com https://www.googleapis.com https://generativelanguage.googleapis.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
      "frame-src 'self' https://accounts.google.com https://www.youtube.com https://www.youtube-nocookie.com",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'self'"
    ].join('; ')
  );
  next();
});

// 2. WAF: Bloqueo de escaneos, path traversal y payloads maliciosos en URL
const WAF_BLOCKED_URL_PATTERNS = [
  /\.\.(?:\/|\\|%2f|%5c)/i,
  /%00|\x00/,
  /\/(?:\.env|\.git|\.svn|\.htaccess|wp-admin|wp-login|wp-content|phpmyadmin|xmlrpc\.php)/i,
  /\.(?:php|asp|aspx|jsp|cgi|sql|bak|sh)(?:\?|$)/i,
  /(?:union\s+select|information_schema|sleep\(\d+\)|benchmark\(|\/etc\/passwd)/i
];

app.use((req, res, next) => {
  const rawUrl = String(req.originalUrl || req.url || '');
  let decodedUrl = rawUrl;
  try {
    decodedUrl = decodeURIComponent(rawUrl);
  } catch (_) {}

  for (const pattern of WAF_BLOCKED_URL_PATTERNS) {
    if (pattern.test(rawUrl) || pattern.test(decodedUrl)) {
      console.warn(`🛡️ [WAF] Solicitud bloqueada desde ${getClientIp(req)}: ${req.method} ${rawUrl.slice(0, 140)}`);
      return res.status(403).json({ success: false, error: 'Solicitud bloqueada por el firewall de seguridad.' });
    }
  }
  return next();
});

// 3. Rate Limiter deslizante en memoria (anti-DDoS y anti fuerza bruta)
function createRateLimiter({ windowMs, maxRequests, keyPrefix, message }) {
  const buckets = new Map();
  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (now > entry.resetAt) buckets.delete(key);
    }
  }, Math.min(windowMs, 60000));
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  return (req, res, next) => {
    const ip = getClientIp(req) || 'unknown';
    const key = `${keyPrefix}:${ip}`;
    const now = Date.now();
    let entry = buckets.get(key);
    if (!entry || now > entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }
    entry.count += 1;
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(Math.max(0, maxRequests - entry.count)));

    if (entry.count > maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      console.warn(`🛡️ [RATE-LIMIT] Límite excedido (${keyPrefix}) para IP ${ip}`);
      return res.status(429).json({
        success: false,
        error: message || 'Demasiadas solicitudes. Por favor espera un momento antes de intentar nuevamente.',
        retryAfterSeconds: retryAfterSec
      });
    }
    return next();
  };
}

const apiGlobalLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 240,
  keyPrefix: 'api',
  message: 'Límite de tráfico superado temporalmente. Reintenta en unos segundos.'
});

const authStrictLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 20,
  keyPrefix: 'auth',
  message: 'Demasiados intentos de inicio de sesión o registro. Por seguridad, espera unos minutos.'
});

const sensitiveWriteLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 35,
  keyPrefix: 'sensitive',
  message: 'Demasiadas solicitudes en esta sección. Intenta nuevamente más tarde.'
});

// Middleware CORS con lista blanca estricta de orígenes autorizados
app.use(cors({
  origin(origin, callback) {
    if (isOriginAllowed(origin)) return callback(null, true);
    console.warn(`🛡️ [CORS] Origen bloqueado: ${origin}`);
    return callback(null, false);
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-device-key'],
  maxAge: 600
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// 4. Sanitización contra Prototype Pollution en req.body y req.query
function sanitizeObjectKeys(value, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 10) return;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) sanitizeObjectKeys(value[i], depth + 1);
    return;
  }
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key];
    } else {
      sanitizeObjectKeys(value[key], depth + 1);
    }
  }
}

app.use((req, res, next) => {
  if (req.body && typeof req.body === 'object') sanitizeObjectKeys(req.body);
  if (req.query && typeof req.query === 'object') sanitizeObjectKeys(req.query);
  next();
});

app.use('/api', apiGlobalLimiter);
app.use([
  '/api/auth/login',
  '/api/login',
  '/api/auth/register',
  '/api/register',
  '/api/auth/check-email',
  '/api/auth/google',
  '/api/google-login',
  '/api/auth/verify-email',
  '/api/auth/resend-verification'
], authStrictLimiter);
app.use(['/api/account', '/api/feedback', '/api/reports', '/api/ai-tutor', '/api/pancho/translate', '/api/social/invite-link'], sensitiveWriteLimiter);

// Servir frontend directamente desde app/src/main/assets (habilitando /.well-known/assetlinks.json para TWA) y rutas legales públicas
const assetsDir = path.join(__dirname, '..', 'app', 'src', 'main', 'assets');
const fs = require('fs');
const rootDir = path.join(__dirname, '..');

function resolvePublicHtmlFile(filename) {
  const candidates = [
    path.join(assetsDir, filename),
    path.join(rootDir, 'public', filename),
    path.join(rootDir, filename)
  ];
  return candidates.find(p => fs.existsSync(p)) || null;
}

['/delete-account', '/delete-account.html'].forEach(route => {
  app.get(route, (req, res, next) => {
    const f = resolvePublicHtmlFile('delete-account.html');
    return f ? res.sendFile(f) : next();
  });
});

['/privacy', '/privacy-policy', '/privacy.html'].forEach(route => {
  app.get(route, (req, res, next) => {
    const f = resolvePublicHtmlFile('privacy.html');
    return f ? res.sendFile(f) : next();
  });
});

['/terms', '/terms-of-use', '/terms.html'].forEach(route => {
  app.get(route, (req, res, next) => {
    const f = resolvePublicHtmlFile('terms.html');
    return f ? res.sendFile(f) : next();
  });
});

app.use(express.static(assetsDir, { dotfiles: 'allow' }));
app.use(express.static(path.join(rootDir, 'public'), { dotfiles: 'allow' }));
app.get('/.well-known/assetlinks.json', (req, res) => {
  const fs = require('fs');
  const candidates = [
    path.join(assetsDir, '.well-known', 'assetlinks.json'),
    path.join(__dirname, '..', 'public', '.well-known', 'assetlinks.json'),
    path.join(__dirname, '..', '.well-known', 'assetlinks.json')
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      res.type('application/json');
      return res.sendFile(p);
    }
  }
  return res.status(404).json({ error: 'assetlinks.json not found' });
});

// Logging middleware
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const duration = Date.now() - start;
    console.log(`[HTTP] ${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`);
  });
  next();
});

// Lista estándar de los 10 módulos
const DEFAULT_MODULE_KEYS = [
  'phrasal_verbs',
  'connectors',
  'everyday_actions',
  'compound_words',
  'affixes_morphology',
  'grammar_path',
  'professional_english',
  'social_dating',
  'internet_slang',
  'toefl_simulator'
];

// Helper: Cálculo de rango según EXP
function calculateRank(exp) {
  const current = Math.max(0, parseInt(exp, 10) || 0);
  if (current < 500) return 'Bronce';
  if (current < 1500) return 'Plata';
  if (current < 3000) return 'Oro';
  if (current < 5000) return 'Platino';
  if (current < 8000) return 'Diamante';
  return 'Maestro';
}

// Helper: Cálculo de nivel según EXP si no se provee explícitamente
function calculateLevel(exp, explicitLevel) {
  const parsedLevel = parseInt(explicitLevel, 10);
  if (!isNaN(parsedLevel) && parsedLevel >= 1) {
    return parsedLevel;
  }
  const currentExp = Math.max(0, parseInt(exp, 10) || 0);
  return Math.max(1, Math.floor(currentExp / 250) + 1);
}

// Helper: Validación estricta de correos reales (formato RFC, anti-desechables, anti-typos, anti-falsos y verificación DNS MX)
const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com', 'tempmail.com', 'temp-mail.org', 'temp-mail.io', 'tempmailo.com',
  '10minutemail.com', '10minutemail.net', '10minutemail.org', 'guerrillamail.com',
  'guerrillamail.org', 'guerrillamail.net', 'guerrillamailblock.com', 'grr.la',
  'sharklasers.com', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'yopmail.es',
  'trashmail.com', 'trashmail.net', 'trashmail.io', 'fakeinbox.com', 'getnada.com',
  'maildrop.cc', 'dispostable.com', 'throwawaymail.com', 'mintemail.com', 'mohmal.com',
  'emailondeck.com', 'mailnesia.com', 'mailcatch.com', 'mytemp.email', 'burnermail.io',
  'tempail.com', 'emailfake.com', 'moakt.com', 'inboxbear.com', 'mail.tm', 'dropmail.me',
  'mail7.io', 'minuteinbox.com', 'tempinbox.com', 'spamgourmet.com', 'mailnator.com',
  'example.com', 'example.org', 'example.net', 'test.com', 'test.org', 'fake.com',
  'falso.com', 'correo.com', 'mail.com.fake', 'localhost', 'invalid', 'none.com', 'null.com'
]);

const EMAIL_DOMAIN_TYPO_SUGGESTIONS = {
  'gmal.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.con': 'gmail.com',
  'hotmal.com': 'hotmail.com',
  'hotmial.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'outlok.com': 'outlook.com',
  'outllok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'yaho.com': 'yahoo.com',
  'yahooo.com': 'yahoo.com',
  'iclod.com': 'icloud.com',
  'icoud.com': 'icloud.com',
  'protonmal.com': 'protonmail.com'
};

const TRUSTED_MAIL_PROVIDERS = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'hotmail.es',
  'live.com', 'live.com.mx', 'yahoo.com', 'yahoo.com.mx', 'yahoo.es',
  'icloud.com', 'me.com', 'mac.com', 'proton.me', 'protonmail.com'
]);

const FAKE_LOCAL_PART_PATTERN = /^(test|testing|fake|falso|demo|asdf|asdfg|qwerty|abc|abcd|xyz|1234|12345|123456|aaa+|xxx+|zzz+|none|null|noreply|no-reply|prueba|usuario|user|guest|invitado|temp|temporal)\d*$/i;

function sanitizeAuthText(value, maxLen = 60) {
  return String(value || '')
    .replace(/[\u0000-\u001F\u007F<>`"'\\;]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim().toLowerCase();
  if (trimmed.length < 6 || trimmed.length > 254) return false;
  if (!/^[a-z0-9](?:[a-z0-9._%+-]{1,62}[a-z0-9])?@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z]{2,12})+$/i.test(trimmed)) {
    return false;
  }
  if (trimmed.includes('..')) return false;
  const [localPart, domain] = trimmed.split('@');
  if (!localPart || localPart.length < 3 || !domain) return false;
  if (EMAIL_DOMAIN_TYPO_SUGGESTIONS[domain]) return false;
  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) return false;
  for (const blocked of DISPOSABLE_EMAIL_DOMAINS) {
    if (domain.endsWith('.' + blocked)) return false;
  }
  if (FAKE_LOCAL_PART_PATTERN.test(localPart)) return false;
  if (/^(.)\1{4,}$/.test(localPart)) return false;
  return true;
}

async function validateRealEmail(email) {
  const trimmed = String(email || '').trim().toLowerCase();
  const domainPart = trimmed.includes('@') ? trimmed.split('@')[1] : '';
  if (domainPart && EMAIL_DOMAIN_TYPO_SUGGESTIONS[domainPart]) {
    return {
      valid: false,
      code: 'EMAIL_TYPO',
      suggestion: `${trimmed.split('@')[0]}@${EMAIL_DOMAIN_TYPO_SUGGESTIONS[domainPart]}`,
      error: `El dominio @${domainPart} parece tener un error de escritura. ¿Quisiste escribir @${EMAIL_DOMAIN_TYPO_SUGGESTIONS[domainPart]}?`
    };
  }
  if (!isValidEmail(trimmed)) {
    return {
      valid: false,
      code: 'INVALID_EMAIL',
      error: 'Usa un correo electrónico real y válido (ej. Gmail, Outlook, iCloud, Yahoo o corporativo). No se permiten correos temporales ni falsos.'
    };
  }
  const domain = trimmed.split('@')[1];
  try {
    const mxRecords = await Promise.race([
      dns.resolveMx(domain),
      new Promise((_, reject) => setTimeout(() => reject(new Error('DNS_TIMEOUT')), 3500))
    ]);
    if (Array.isArray(mxRecords) && mxRecords.length > 0 && mxRecords.some((r) => r && r.exchange)) {
      return { valid: true };
    }
    return {
      valid: false,
      error: 'El dominio del correo no recibe mensajes reales (sin registros MX válidos).'
    };
  } catch (dnsErr) {
    if (dnsErr && (dnsErr.code === 'ENOTFOUND' || dnsErr.code === 'ENODATA' || dnsErr.code === 'NXDOMAIN')) {
      return {
        valid: false,
        error: 'El dominio del correo electrónico no existe o no puede recibir correos.'
      };
    }
    // Si hay timeout de red DNS temporal en el servidor, solo permitir proveedores principales verificados
    if (TRUSTED_MAIL_PROVIDERS.has(domain)) {
      return { valid: true };
    }
    return {
      valid: false,
      error: 'No se pudo verificar el dominio del correo. Usa un proveedor real (Gmail, Outlook, iCloud, Yahoo o Proton).'
    };
  }
}

function canonicalizeEmail(email) {
  const trimmed = String(email || '').trim().toLowerCase();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0) return trimmed;
  let local = trimmed.slice(0, atIdx);
  let domain = trimmed.slice(atIdx + 1);
  if (domain === 'googlemail.com') domain = 'gmail.com';
  const plusIdx = local.indexOf('+');
  if (plusIdx > 0) local = local.slice(0, plusIdx);
  if (domain === 'gmail.com') {
    local = local.replace(/\./g, '');
  }
  return `${local}@${domain}`;
}

function isEmailDeliveryConfigured() {
  return Boolean(
    String(process.env.RESEND_API_KEY || '').trim() ||
    String(process.env.BREVO_API_KEY || '').trim() ||
    String(process.env.SENDGRID_API_KEY || '').trim()
  );
}

async function sendVerificationEmail(toEmail, username, code) {
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  const brevoKey = String(process.env.BREVO_API_KEY || '').trim();
  const sendgridKey = String(process.env.SENDGRID_API_KEY || '').trim();
  const fromAddr = String(process.env.EMAIL_FROM || 'EnglishMexa-TutorIA <no-reply@englishmexa.app>').trim();
  const safeUser = String(username || '').replace(/[<>&"]/g, '');
  const subject = 'Código de verificación de tu cuenta EnglishMexa-TutorIA';
  const htmlBody = `<div style="font-family:Inter,Arial,sans-serif;background:#0b0f19;color:#f8fafc;padding:28px;border-radius:14px;max-width:460px;margin:auto;border:1px solid #1e293b;">
    <h2 style="margin:0 0 10px;color:#38bdf8;">EnglishMexa-TutorIA</h2>
    <p style="margin:0 0 14px;color:#cbd5e1;">Hola <b>${safeUser}</b>, usa este código de 6 dígitos para verificar que tu correo es real y activar tu cuenta:</p>
    <div style="font-size:32px;font-weight:800;letter-spacing:8px;text-align:center;padding:16px;background:#111827;border:1px solid #38bdf8;border-radius:10px;color:#ffffff;">${code}</div>
    <p style="margin:14px 0 0;font-size:12px;color:#94a3b8;">Este código expira en 10 minutos y solo tiene 5 intentos. Si no solicitaste este registro, ignora este correo.</p>
  </div>`;

  if (resendKey) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [toEmail],
          subject,
          html: htmlBody
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (resp.ok) {
        return { delivered: true, provider: 'resend' };
      }
      console.warn('⚠️ [EMAIL-VERIFY] Resend rechazó el envío con estado:', resp.status);
    } catch (mailErr) {
      console.warn('⚠️ [EMAIL-VERIFY] Error enviando correo con Resend:', mailErr.message);
    }
  }

  if (brevoKey) {
    try {
      const fromMatch = fromAddr.match(/^(.*?)<([^>]+)>$/);
      const senderName = fromMatch ? fromMatch[1].trim() || 'EnglishMexa-TutorIA' : 'EnglishMexa-TutorIA';
      const senderEmail = fromMatch ? fromMatch[2].trim() : fromAddr;
      const resp = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          sender: { name: senderName, email: senderEmail },
          to: [{ email: toEmail, name: safeUser || toEmail }],
          subject,
          htmlContent: htmlBody
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (resp.ok) {
        return { delivered: true, provider: 'brevo' };
      }
      console.warn('⚠️ [EMAIL-VERIFY] Brevo rechazó el envío con estado:', resp.status);
    } catch (mailErr) {
      console.warn('⚠️ [EMAIL-VERIFY] Error enviando correo con Brevo:', mailErr.message);
    }
  }

  if (sendgridKey) {
    try {
      const fromMatch = fromAddr.match(/^(.*?)<([^>]+)>$/);
      const senderName = fromMatch ? fromMatch[1].trim() || 'EnglishMexa-TutorIA' : 'EnglishMexa-TutorIA';
      const senderEmail = fromMatch ? fromMatch[2].trim() : fromAddr;
      const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${sendgridKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: toEmail }] }],
          from: { email: senderEmail, name: senderName },
          subject,
          content: [{ type: 'text/html', value: htmlBody }]
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (resp.ok) {
        return { delivered: true, provider: 'sendgrid' };
      }
      console.warn('⚠️ [EMAIL-VERIFY] SendGrid rechazó el envío con estado:', resp.status);
    } catch (mailErr) {
      console.warn('⚠️ [EMAIL-VERIFY] Error enviando correo con SendGrid:', mailErr.message);
    }
  }

  return { delivered: false, provider: 'none' };
}

// Helper: Generación y verificación de JWT (usa jsonwebtoken con fallback nativo HMAC-SHA256)
function generateToken(user, stats = {}) {
  const payload = {
    id: user.id,
    game_id: user.game_id || null,
    username: user.username,
    email: user.email || null,
    role: user.role || 'user',
    email_verified: Boolean(user.email_verified),
    exp_points: stats.exp ?? 0,
    rank: stats.rank || calculateRank(stats.exp ?? 0)
  };

  if (jwt) {
    return jwt.sign(payload, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
  }

  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const nowSec = Math.floor(Date.now() / 1000);
  const body = Buffer.from(
    JSON.stringify({ ...payload, iat: nowSec, exp: nowSec + 7 * 24 * 3600 })
  ).toString('base64url');
  const signature = crypto
    .createHmac('sha256', JWT_SECRET)
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  try {
    if (jwt) {
      return jwt.verify(token, JWT_SECRET);
    }
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const expectedSig = crypto
      .createHmac('sha256', JWT_SECRET)
      .update(`${parts[0]}.${parts[1]}`)
      .digest('base64url');
    const a = Buffer.from(parts[2], 'utf8');
    const b = Buffer.from(expectedSig, 'utf8');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (payload && payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch (_) {
    return null;
  }
}

async function resolveAuthenticatedUser(req) {
  const token = extractTokenFromHeader(req);
  if (!token) return null;
  const decoded = verifyToken(token);
  if (!decoded || !decoded.id) return null;
  const userRes = await pool.query(
    'SELECT id, game_id, username, email, role, exp, rank, streak_days, email_verified, provider FROM users WHERE id = $1',
    [decoded.id]
  );
  if (userRes.rows.length === 0) return null;
  return userRes.rows[0];
}

async function requireAuth(req, res, next) {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        error: 'Sesión inválida o expirada. Inicia sesión nuevamente.'
      });
    }
    req.authUser = user;
    req.user = user;
    return next();
  } catch (err) {
    console.error('❌ [AUTH] Error en requireAuth:', err.message);
    return handleDatabaseError(res, err, 'Error validando sesión.');
  }
}

async function requireVerifiedAuth(req, res, next) {
  try {
    const user = await resolveAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        code: 'AUTH_REQUIRED',
        error: 'Debes iniciar sesión con tu cuenta para usar el chat global y la red social.'
      });
    }
    if (user.role === 'guest' || String(user.username || '').toLowerCase() === 'invitado') {
      return res.status(403).json({
        success: false,
        code: 'GUEST_FORBIDDEN',
        error: 'El chat global está bloqueado en modo invitado. Inicia sesión o crea una cuenta para participar.'
      });
    }
    // Exigir verificación real de correo (excepto admin, reviewer o cuentas Google verificadas)
    const isAutoTrusted = user.role === 'admin' || user.role === 'reviewer' || user.provider === 'google';
    if (!user.email_verified && !isAutoTrusted) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        requiresVerification: true,
        email: user.email,
        error: 'Debes verificar tu correo electrónico con el código de 6 dígitos antes de usar funciones sociales.'
      });
    }
    if (!user.game_id) {
      try {
        const assignedId = await generateUniqueGameId(pool, null);
        await pool.query('UPDATE users SET game_id = $1 WHERE id = $2', [assignedId, user.id]);
        user.game_id = assignedId;
      } catch (_) {
        user.game_id = 'MENG-' + String(user.id).padStart(4, '0');
      }
    }
    req.authUser = user;
    req.user = user;
    return next();
  } catch (err) {
    console.error('❌ [AUTH] Error en requireVerifiedAuth:', err.message);
    return handleDatabaseError(res, err, 'Error validando sesión de usuario.');
  }
}

async function generateUniqueGameId(client, preferredId = null) {
  if (preferredId && /^MENG-[A-Z0-9]{4,8}$/i.test(String(preferredId).trim())) {
    const candidate = String(preferredId).trim().toUpperCase();
    const exists = await client.query('SELECT 1 FROM users WHERE game_id = $1', [candidate]);
    if (exists.rows.length === 0) return candidate;
  }
  const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  for (let attempt = 0; attempt < 12; attempt++) {
    let code = 'MENG-';
    const len = attempt < 6 ? 4 : 6;
    for (let i = 0; i < len; i++) {
      code += chars.charAt(crypto.randomInt(0, chars.length));
    }
    const exists = await client.query('SELECT 1 FROM users WHERE game_id = $1', [code]);
    if (exists.rows.length === 0) return code;
  }
  return 'MENG-' + crypto.randomBytes(3).toString('hex').toUpperCase();
}

function extractTokenFromHeader(req) {
  const authHeader = req.headers && req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

// ========================================================
// SEGURIDAD DE ADMINISTRACIÓN: CONTROL DE IP Y DISPOSITIVO MAESTRO
// ========================================================
const ADMIN_DENIED_ERROR = { error: 'Acceso denegado: Dispositivo o red no autorizada para administración' };
const ADMIN_DEVICE_KEY = process.env.ADMIN_DEVICE_KEY || '';

const ALLOWED_ADMIN_IPS = new Set([
  '::1',
  '127.0.0.1',
  '::ffff:127.0.0.1',
  '192.168.1.76',
  '::ffff:192.168.1.76',
  'localhost'
]);

const ALLOWED_IPV6_PREFIX = '2806:10be:7:2d74:';

function getClientIp(req) {
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (forwarded && typeof forwarded === 'string') {
    const first = forwarded.split(',')[0].trim();
    if (first) return first;
  }
  return (req.socket && req.socket.remoteAddress) || req.ip || '';
}

function isAllowedAdminIp(rawIp) {
  if (!rawIp) return false;
  let ip = String(rawIp).trim().toLowerCase();

  // Eliminar prefijo IPv4 mapeado en IPv6 si existe
  if (ip.startsWith('::ffff:')) {
    const unmapped = ip.slice(7);
    if (ALLOWED_ADMIN_IPS.has(unmapped)) return true;
  }

  // 1. Coincidencia exacta con lista blanca local / desarrollo
  if (ALLOWED_ADMIN_IPS.has(ip)) return true;

  // 2. Prefijo IPv6 del módem del desarrollador (2806:10be:7:2d74::/64)
  if (
    ip.startsWith(ALLOWED_IPV6_PREFIX.toLowerCase()) ||
    ip.startsWith('2806:10be:7:2d74::') ||
    ip.startsWith('2806:10be:0007:2d74:')
  ) {
    return true;
  }

  // 3. Variable de entorno opcional de respaldo en Render (ADMIN_ALLOWED_IP)
  const envAllowedIp = process.env.ADMIN_ALLOWED_IP;
  if (envAllowedIp) {
    const envList = envAllowedIp.split(',').map((item) => item.trim().toLowerCase());
    if (envList.includes(ip) || envList.includes(rawIp.trim().toLowerCase())) {
      return true;
    }
  }

  return false;
}

function isValidAdminDevice(req) {
  if (!ADMIN_DEVICE_KEY) return false;
  const deviceKey = req.headers && req.headers['x-admin-device-key'];
  if (!deviceKey || typeof deviceKey !== 'string') return false;
  const a = Buffer.from(deviceKey.trim(), 'utf8');
  const b = Buffer.from(ADMIN_DEVICE_KEY, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Middleware: Lista blanca estricta de IP Y Dispositivo Maestro para Admin
function adminIpWhitelist(req, res, next) {
  const clientIp = getClientIp(req);
  const hasValidDevice = isValidAdminDevice(req);
  const isAllowedIp = isAllowedAdminIp(clientIp);

  if (hasValidDevice && isAllowedIp) {
    return next();
  }

  console.warn(`🛡️ [ADMIN-SECURITY] Acceso bloqueado a ruta de administración desde IP: ${clientIp}, deviceKey: ${hasValidDevice ? 'válido' : (req.headers && req.headers['x-admin-device-key'] ? 'inválido' : 'ausente')}`);
  return res.status(403).json(ADMIN_DENIED_ERROR);
}

// Middleware: Verificación estricta de autorización JWT + Rol en BD para Administradores
async function requireAdmin(req, res, next) {
  try {
    const clientIp = getClientIp(req);
    if (!isValidAdminDevice(req) || !isAllowedAdminIp(clientIp)) {
      return res.status(403).json(ADMIN_DENIED_ERROR);
    }

    const token = extractTokenFromHeader(req);
    if (!token) {
      return res.status(403).json({ error: 'Acceso no autorizado' });
    }

    const decoded = verifyToken(token);
    if (!decoded || !decoded.id) {
      return res.status(403).json({ error: 'Acceso no autorizado' });
    }

    const userRes = await pool.query(
      'SELECT id, username, email, role FROM users WHERE id = $1',
      [decoded.id]
    );
    if (userRes.rows.length > 0 && userRes.rows[0].role === 'admin') {
      req.user = userRes.rows[0];
      req.adminUser = userRes.rows[0];
      return next();
    }

    return res.status(403).json({ error: 'Acceso no autorizado' });
  } catch (err) {
    console.error('❌ [AUTH-ADMIN] Error en requireAdmin:', err.message);
    return res.status(403).json({ error: 'Acceso no autorizado' });
  }
}

// Helper: Clasificación y respuesta limpia de errores de base de datos
function isDatabaseUnavailableError(err) {
  if (!err) return false;
  const unavailableCodes = new Set([
    'ECONNREFUSED',
    'ETIMEDOUT',
    'ENOTFOUND',
    'ECONNRESET',
    'EPIPE',
    '57P01', // admin_shutdown
    '57P02', // crash_shutdown
    '57P03', // cannot_connect_now
    '08000', // connection_exception
    '08003', // connection_does_not_exist
    '08006', // connection_failure
    '08001', // sqlclient_unable_to_establish_sqlconnection
    '08004', // sqlserver_rejected_establishment_of_sqlconnection
    '3D000', // invalid_catalog_name (db does not exist)
    '28P01'  // invalid_password
  ]);
  if (err.code && unavailableCodes.has(err.code)) return true;
  const msg = (err.message || '').toLowerCase();
  return (
    msg.includes('connect econnrefused') ||
    msg.includes('connection terminated') ||
    msg.includes('timeout expired') ||
    msg.includes('the database system is starting up') ||
    msg.includes('no pg_hba.conf entry')
  );
}

function handleDatabaseError(res, err, contextMessage = 'Error interno en el servidor.') {
  const isProd = Boolean(process.env.RENDER || process.env.NODE_ENV === 'production');
  if (isDatabaseUnavailableError(err)) {
    return res.status(503).json({
      success: false,
      online: false,
      error: 'El servidor de base de datos PostgreSQL no responde o no está disponible temporalmente.',
      code: 'DB_UNAVAILABLE'
    });
  }

  if (err && err.code === '23505') {
    return res.status(409).json({
      success: false,
      error: 'Conflicto de duplicidad en los datos enviados.',
      code: 'DUPLICATE_ENTRY'
    });
  }

  if (err && (err.code === '55P03' || err.code === '40P01' || err.code === '57014')) {
    return res.status(503).json({
      success: false,
      error: 'La operación excedió el tiempo de espera por concurrencia. Reintente en unos instantes.',
      code: 'DB_CONCURRENCY_TIMEOUT'
    });
  }

  return res.status(500).json({
    success: false,
    error: contextMessage,
    code: 'INTERNAL_ERROR',
    ...(isProd ? {} : { details: err ? err.message : 'Error desconocido' })
  });
}

async function safeRollback(client) {
  if (!client) return;
  try {
    await client.query('ROLLBACK');
  } catch (rollbackErr) {
    console.warn('⚠️ [PG-ROLLBACK] No se pudo hacer rollback:', rollbackErr.message);
  }
}

// ========================================================
// ENDPOINTS REST
// ========================================================

// 1. Health & Estado del Backend (/api/health)
app.get('/api/health', async (req, res) => {
  let dbStatus = 'disconnected';
  let dbTimestamp = null;
  let dbOnline = false;

  try {
    const queryPromise = pool.query('SELECT NOW() as now, current_database() as db');
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('DB health check timeout')), 2000)
    );
    const result = await Promise.race([queryPromise, timeoutPromise]);
    dbStatus = 'connected';
    dbOnline = true;
    dbTimestamp = result.rows[0].now;
  } catch (err) {
    dbStatus = `error: ${err.message}`;
  }

  return res.status(200).json({
    status: 'ok',
    online: true,
    dbConnected: dbOnline,
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    postgres: {
      status: dbStatus,
      database: 'english_app_r0ka',
      mode: process.env.RENDER ? 'Render Internal' : 'Render External (Local)',
      serverTime: dbTimestamp
    },
    websocket: {
      connectedClients: wss ? wss.clients.size : 0
    }
  });
});

// 1.1. Control de Versiones de la Aplicación y Actualización Forzada (/api/app/version)
app.get('/api/app/version', (req, res) => {
  const force = req.query.force === 'true';
  return res.status(200).json({
    minRequiredVersion: 1,
    latestVersion: 2,
    forceUpdate: force || false,
    updateUrl: 'https://english-app-frontend-3j9w.onrender.com',
    releaseNotes: 'Optimizaciones de rendimiento, modulos de academia interactivos y soporte de audio.',
    // Campos de compatibilidad adicional para clientes existentes
    minVersion: 1,
    downloadUrl: 'https://english-app-frontend-3j9w.onrender.com',
    message: 'Se requiere actualizar la aplicación para continuar sincronizando con PostgreSQL y Three.js.'
  });
});

// 1.9. GET /api/auth/config — Configuración pública de autenticación OAuth (sin secretos)
const DEFAULT_GOOGLE_WEB_CLIENT_ID = '896790960009-5hog4cujuo4ee9vt4eg0nu06tharkiec.apps.googleusercontent.com';
const ANDROID_GOOGLE_CLIENT_ID = '896790960009-t0jpuqsc9tebvaeo5d4avbpc381mt4vs.apps.googleusercontent.com';
function getConfiguredGoogleClientId() {
  const envVal = String(process.env.GOOGLE_CLIENT_ID || '').trim();
  if (envVal && envVal.includes('.apps.googleusercontent.com') && !envVal.includes('your_google')) {
    return envVal;
  }
  return DEFAULT_GOOGLE_WEB_CLIENT_ID;
}
function getAllowedGoogleAudiences() {
  return Array.from(new Set([
    getConfiguredGoogleClientId(),
    DEFAULT_GOOGLE_WEB_CLIENT_ID,
    ANDROID_GOOGLE_CLIENT_ID
  ].filter(Boolean)));
}

app.get('/api/auth/config', (req, res) => {
  const googleClientId = getConfiguredGoogleClientId();
  return res.json({
    success: true,
    appName: 'EnglishMexa-TutorIA',
    googleClientId,
    googleOAuthEnabled: Boolean(googleClientId && googleClientId.includes('.apps.googleusercontent.com')),
    requiresEmailCode: true,
    emailVerificationConfigured: isEmailDeliveryConfigured()
  });
});

// 1.95. POST /api/auth/check-email — Verifica formato real, MX y unicidad estricta sin exponer PII
app.post('/api/auth/check-email', async (req, res) => {
  try {
    const cleanEmail = String((req.body && req.body.email) || '').trim().toLowerCase().slice(0, 254);
    const emailCheck = await validateRealEmail(cleanEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({
        success: false,
        available: false,
        code: emailCheck.code || 'INVALID_EMAIL',
        suggestion: emailCheck.suggestion || null,
        error: emailCheck.error
      });
    }
    const canonEmail = canonicalizeEmail(cleanEmail);
    const existing = await pool.query(
      'SELECT id, email_verified FROM users WHERE LOWER(TRIM(email)) = LOWER($1) OR canonical_email = $2 LIMIT 1',
      [cleanEmail, canonEmail]
    );
    if (existing.rows.length > 0) {
      const pending = !existing.rows[0].email_verified;
      return res.status(409).json({
        success: false,
        available: false,
        code: pending ? 'EMAIL_PENDING_VERIFICATION' : 'EMAIL_ALREADY_EXISTS',
        requiresVerification: pending,
        error: pending
          ? 'Este correo ya inició un registro pendiente de verificación. Ingresa el código enviado a tu correo o solicita uno nuevo.'
          : 'Ya existe una cuenta registrada con este correo electrónico. No se permite crear otra cuenta con el mismo correo; inicia sesión.'
      });
    }
    return res.json({ success: true, available: true });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error verificando disponibilidad del correo.');
  }
});

// 2. POST /api/auth/register & POST /api/register
const handleRegisterEndpoint = async (req, res) => {
  let client = null;
  try {
    const { username, name, email, password, game_id, gameId } = req.body || {};
    const cleanUser = sanitizeAuthText(username || name || (email ? String(email).split('@')[0] : ''), 40);
    const cleanEmail = String(email || '').trim().toLowerCase().slice(0, 254);
    const cleanPass = password !== undefined && password !== null ? String(password) : '';

    if (!cleanUser || cleanUser.length < 2 || cleanUser.length > 40) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_USERNAME',
        error: 'El nombre de usuario debe tener entre 2 y 40 caracteres.'
      });
    }

    if (!/^[a-zA-Z0-9._\-\u00C0-\u024F ]{2,40}$/.test(cleanUser)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_USERNAME_CHARS',
        error: 'El nombre de usuario solo puede incluir letras, números, espacios, puntos o guiones.'
      });
    }

    const reservedNames = new Set(['admin', 'administrator', 'administrador', 'invitado', 'guest', 'system', 'root', 'soporte', 'support', 'moderator']);
    if (reservedNames.has(cleanUser.toLowerCase())) {
      return res.status(400).json({
        success: false,
        code: 'RESERVED_USERNAME',
        error: 'Ese nombre de usuario está reservado por el sistema.'
      });
    }

    if (!cleanPass || cleanPass.trim().length < 6 || cleanPass.length > 128) {
      return res.status(400).json({
        success: false,
        code: 'WEAK_PASSWORD',
        error: 'La contraseña es obligatoria y debe tener entre 6 y 128 caracteres.'
      });
    }

    // Validación estricta de correo electrónico real (formato RFC, anti-desechables, anti-typos y DNS MX)
    const emailCheck = await validateRealEmail(cleanEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({
        success: false,
        code: emailCheck.code || 'INVALID_EMAIL',
        suggestion: emailCheck.suggestion || null,
        error: emailCheck.error
      });
    }

    const canonEmail = canonicalizeEmail(cleanEmail);

    // Registro público SIEMPRE crea usuarios estándar con 0 EXP inicial (cero escalamiento de privilegios)
    const userRole = 'user';
    const userExp = 0;
    const userRank = 'Bronce';

    client = await pool.connect();
    await client.query('BEGIN');

    // Comprobar unicidad estricta de correo (exacto en minúsculas Y canónico anti-alias/puntos)
    const existingEmail = await client.query(
      'SELECT id, email, email_verified, provider FROM users WHERE LOWER(TRIM(email)) = LOWER($1) OR canonical_email = $2 LIMIT 1',
      [cleanEmail, canonEmail]
    );
    if (existingEmail.rows.length > 0) {
      const found = existingEmail.rows[0];
      await safeRollback(client);
      if (!found.email_verified && found.provider === 'local') {
        return res.status(409).json({
          success: false,
          code: 'EMAIL_PENDING_VERIFICATION',
          requiresVerification: true,
          email: found.email,
          error: 'Ya existe un registro pendiente de verificación con este correo electrónico. Ingresa tu código de 6 dígitos o reenvíalo; no se puede crear otra cuenta con el mismo correo.'
        });
      }
      return res.status(409).json({
        success: false,
        code: 'EMAIL_ALREADY_EXISTS',
        error: 'Ya existe una cuenta registrada con este correo electrónico. No se permite crear más de una cuenta con el mismo correo; inicia sesión con tu cuenta existente.'
      });
    }

    // Comprobar existencia por username (case-insensitive) - Rechazo con HTTP 409
    const existingUser = await client.query('SELECT id FROM users WHERE LOWER(TRIM(username)) = LOWER($1) LIMIT 1', [cleanUser]);
    if (existingUser.rows.length > 0) {
      await safeRollback(client);
      return res.status(409).json({
        success: false,
        code: 'USERNAME_ALREADY_EXISTS',
        error: 'Ese nombre de usuario ya está registrado. Elige otro nombre de usuario.'
      });
    }

    const assignedGameId = await generateUniqueGameId(client, game_id || gameId);

    // Generar código real criptográfico de 6 dígitos y almacenar ÚNICAMENTE su hash bcrypt
    const verificationCode = String(crypto.randomInt(100000, 1000000));
    const [passwordHash, verificationCodeHash] = await Promise.all([
      bcrypt.hash(cleanPass, 10),
      bcrypt.hash(verificationCode, 10)
    ]);

    // Insertar usuario en estado PENDIENTE DE VERIFICACIÓN (email_verified = FALSE) hasta confirmar código real
    const userRes = await client.query(
      `INSERT INTO users (
         game_id, username, email, canonical_email, password, password_hash, role, exp, rank, streak_days, provider,
         email_verified, verification_code_hash, verification_expires_at, verification_attempts, verification_last_sent_at
       )
       VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, 1, 'local', FALSE, $9, NOW() + INTERVAL '10 minutes', 0, NOW())
       RETURNING id, game_id, username, email, role, exp, rank, streak_days, provider, email_verified, created_at`,
      [assignedGameId, cleanUser, cleanEmail, canonEmail, passwordHash, userRole, userExp, userRank, verificationCodeHash]
    );
    const newUser = userRes.rows[0];

    // Insertar estadísticas iniciales
    await client.query(
      `INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login)
       VALUES ($1, $2, 1, $3, 1, NOW())
       ON CONFLICT (user_id) DO UPDATE SET last_login = NOW()`,
      [newUser.id, userExp, userRank]
    );

    // Inicializar módulos de aprendizaje por defecto
    for (const modKey of DEFAULT_MODULE_KEYS) {
      await client.query(
        `INSERT INTO module_progress (user_id, module_id, current_level, completed_nodes, updated_at)
         VALUES ($1, $2, 1, '[]'::jsonb, NOW())
         ON CONFLICT (user_id, module_id) DO UPDATE SET updated_at = NOW()`,
        [newUser.id, modKey]
      );
    }

    // Enviar código real por correo electrónico ANTES de confirmar la transacción (cero códigos falsos ni cuentas fantasma)
    const delivery = await sendVerificationEmail(newUser.email, newUser.username, verificationCode);
    if (!delivery.delivered) {
      await safeRollback(client);
      return res.status(503).json({
        success: false,
        code: 'EMAIL_DELIVERY_UNAVAILABLE',
        error: 'No se pudo enviar el código de verificación real a tu correo en este momento. El servidor requiere configurar un proveedor de correo (RESEND_API_KEY, BREVO_API_KEY o SENDGRID_API_KEY), o puedes iniciar sesión inmediatamente con tu cuenta real de Google.'
      });
    }

    await client.query('COMMIT');

    return res.status(201).json({
      success: true,
      requiresVerification: true,
      verificationEmailDelivered: true,
      expiresInMinutes: 10,
      email: newUser.email,
      gameId: newUser.game_id,
      email_verified: false,
      message: `Enviamos un código de verificación real de 6 dígitos a ${newUser.email}. Ingrésalo para activar tu cuenta.`
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [AUTH-REGISTER] Error registrando usuario:', err.message);
    if (err && err.code === '23505') {
      const detail = String(err.detail || err.constraint || '').toLowerCase();
      const isEmailDup = detail.includes('email') || detail.includes('canonical');
      return res.status(409).json({
        success: false,
        code: isEmailDup ? 'EMAIL_ALREADY_EXISTS' : 'USERNAME_ALREADY_EXISTS',
        error: isEmailDup
          ? 'Ya existe una cuenta registrada con este correo electrónico. No se permite crear otra cuenta con el mismo correo; inicia sesión con tu cuenta.'
          : 'Ese nombre de usuario o correo electrónico ya está registrado en la base de datos.'
      });
    }
    return handleDatabaseError(res, err, 'Error interno al registrar el usuario.');
  } finally {
    if (client) client.release();
  }
};
app.post('/api/auth/register', handleRegisterEndpoint);
app.post('/api/register', handleRegisterEndpoint);

// 2.1. POST /api/auth/verify-email — Verificación real y obligatoria mediante código de 6 dígitos
app.post('/api/auth/verify-email', async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const code = String((req.body && req.body.code) || '').trim();
    if (!email || !/^\d{6}$/.test(code)) {
      return res.status(400).json({
        success: false,
        error: 'Ingresa tu correo y el código real de verificación de 6 dígitos.'
      });
    }

    const canonEmail = canonicalizeEmail(email);
    const uRes = await pool.query(
      `SELECT id, game_id, username, email, role, exp, rank, streak_days, avatar_url, provider,
              email_verified, verification_code_hash, verification_expires_at, verification_attempts, created_at
       FROM users WHERE LOWER(TRIM(email)) = LOWER($1) OR canonical_email = $2 LIMIT 1`,
      [email, canonEmail]
    );
    if (uRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Cuenta no encontrada.' });
    }

    const user = uRes.rows[0];
    if (user.email_verified) {
      return res.status(409).json({
        success: false,
        code: 'ALREADY_VERIFIED',
        error: 'Esta cuenta ya fue verificada anteriormente. Inicia sesión con tu contraseña.'
      });
    }

    if ((user.verification_attempts || 0) >= 5) {
      await pool.query(
        'UPDATE users SET verification_code_hash = NULL, verification_expires_at = NULL WHERE id = $1',
        [user.id]
      );
      return res.status(429).json({
        success: false,
        code: 'MAX_ATTEMPTS_EXCEEDED',
        error: 'Se superó el máximo de 5 intentos y el código fue anulado. Solicita un nuevo código.'
      });
    }

    if (!user.verification_code_hash || !user.verification_expires_at || new Date(user.verification_expires_at).getTime() < Date.now()) {
      return res.status(400).json({
        success: false,
        code: 'CODE_EXPIRED',
        error: 'El código expiró o ya fue utilizado. Solicita un nuevo código de verificación.'
      });
    }

    const isMatch = await bcrypt.compare(code, user.verification_code_hash);
    if (!isMatch) {
      const nextAttempts = (user.verification_attempts || 0) + 1;
      if (nextAttempts >= 5) {
        await pool.query(
          'UPDATE users SET verification_attempts = $1, verification_code_hash = NULL, verification_expires_at = NULL WHERE id = $2',
          [nextAttempts, user.id]
        );
        return res.status(429).json({
          success: false,
          code: 'MAX_ATTEMPTS_EXCEEDED',
          error: 'Demasiados intentos incorrectos. El código fue invalidado; solicita uno nuevo.'
        });
      }
      await pool.query('UPDATE users SET verification_attempts = $1 WHERE id = $2', [nextAttempts, user.id]);
      return res.status(401).json({
        success: false,
        code: 'INVALID_CODE',
        remainingAttempts: 5 - nextAttempts,
        error: `Código incorrecto (${5 - nextAttempts} intentos restantes). Revisa tu bandeja de entrada o spam.`
      });
    }

    await pool.query(
      `UPDATE users
       SET email_verified = TRUE,
           verification_code_hash = NULL,
           verification_expires_at = NULL,
           verification_attempts = 0,
           updated_at = NOW()
       WHERE id = $1`,
      [user.id]
    );

    const [statsRes, modulesRes] = await Promise.all([
      pool.query('SELECT exp, level, rank, streak_days, last_login FROM user_stats WHERE user_id = $1', [user.id]),
      pool.query('SELECT module_id, current_level, completed_nodes, updated_at FROM module_progress WHERE user_id = $1 ORDER BY module_id ASC', [user.id])
    ]);
    const stats = statsRes.rows[0] || { exp: user.exp || 0, level: 1, rank: user.rank || 'Bronce', streak_days: user.streak_days || 1 };

    const verifiedUser = { ...user, email_verified: true };
    const token = generateToken(verifiedUser, stats);

    broadcastWebSocketMessage({
      type: 'user_registered',
      username: verifiedUser.username,
      role: verifiedUser.role,
      game_id: verifiedUser.game_id,
      timestamp: new Date().toISOString()
    });
    broadcastAdminWebSocketMessage({
      type: 'admin_user_registered',
      id: verifiedUser.id,
      username: verifiedUser.username,
      email: verifiedUser.email,
      role: verifiedUser.role,
      game_id: verifiedUser.game_id,
      timestamp: new Date().toISOString()
    });

    return res.json({
      success: true,
      message: '¡Correo verificado correctamente! Bienvenido a EnglishMexa-TutorIA.',
      token,
      role: verifiedUser.role,
      exp: stats.exp,
      rank: stats.rank,
      email_verified: true,
      user: {
        id: verifiedUser.id,
        game_id: verifiedUser.game_id,
        gameId: verifiedUser.game_id,
        username: verifiedUser.username,
        email: verifiedUser.email,
        role: verifiedUser.role,
        avatar_url: verifiedUser.avatar_url,
        exp: stats.exp,
        level: stats.level || 1,
        rank: stats.rank,
        streak_days: stats.streak_days || 1,
        provider: verifiedUser.provider || 'local',
        email_verified: true,
        created_at: verifiedUser.created_at
      },
      stats,
      modules: modulesRes.rows
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error verificando la cuenta.');
  }
});

// 2.2. POST /api/auth/resend-verification — Reenvía nuevo código real de 6 dígitos con enfriamiento de 60s
app.post('/api/auth/resend-verification', async (req, res) => {
  try {
    const email = String((req.body && req.body.email) || '').trim().toLowerCase();
    const check = await validateRealEmail(email);
    if (!check.valid) {
      return res.status(400).json({ success: false, error: check.error });
    }
    const canonEmail = canonicalizeEmail(email);
    const uRes = await pool.query(
      'SELECT id, username, email, email_verified, verification_last_sent_at FROM users WHERE LOWER(TRIM(email)) = LOWER($1) OR canonical_email = $2 LIMIT 1',
      [email, canonEmail]
    );
    if (uRes.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'No existe una cuenta registrada con ese correo.' });
    }
    const user = uRes.rows[0];
    if (user.email_verified) {
      return res.json({ success: true, alreadyVerified: true, message: 'Tu cuenta ya está verificada. Puedes iniciar sesión.' });
    }
    if (user.verification_last_sent_at) {
      const elapsedSec = Math.floor((Date.now() - new Date(user.verification_last_sent_at).getTime()) / 1000);
      if (elapsedSec < 60) {
        return res.status(429).json({
          success: false,
          code: 'RESEND_COOLDOWN',
          retryAfterSeconds: 60 - elapsedSec,
          error: `Espera ${60 - elapsedSec} segundos antes de solicitar otro código.`
        });
      }
    }
    const code = String(crypto.randomInt(100000, 1000000));
    const codeHash = await bcrypt.hash(code, 10);
    const delivery = await sendVerificationEmail(user.email, user.username, code);
    if (!delivery.delivered) {
      return res.status(503).json({
        success: false,
        code: 'EMAIL_DELIVERY_UNAVAILABLE',
        error: 'No se pudo enviar el correo de verificación en este momento. Configura RESEND_API_KEY, BREVO_API_KEY o SENDGRID_API_KEY en el servidor.'
      });
    }
    await pool.query(
      `UPDATE users
       SET verification_code_hash = $1,
           verification_expires_at = NOW() + INTERVAL '10 minutes',
           verification_attempts = 0,
           verification_last_sent_at = NOW(),
           updated_at = NOW()
       WHERE id = $2`,
      [codeHash, user.id]
    );
    return res.json({
      success: true,
      verificationEmailDelivered: true,
      expiresInMinutes: 10,
      message: `Enviamos un nuevo código real de 6 dígitos a ${user.email}.`
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error reenviando el código.');
  }
});

// 3. POST /api/auth/login & POST /api/login
const handleLoginEndpoint = async (req, res) => {
  try {
    const { username, identifier, email, password } = req.body || {};
    const userIdent = String(email || identifier || username || '').trim();
    const rawPass = password !== undefined && password !== null ? String(password) : '';

    // Queda terminantemente prohibido autorizar cadenas vacías
    if (!userIdent || !rawPass || !rawPass.trim()) {
      return res.status(401).json({
        success: false,
        error: 'Credenciales inválidas: el usuario/correo y la contraseña son obligatorios y no pueden estar vacíos.'
      });
    }

    // Comprobar obligatoriamente que el usuario o correo exista en la base de datos
    const identCanon = userIdent.includes('@') ? canonicalizeEmail(userIdent) : null;
    const userRes = await pool.query(
      `SELECT id, game_id, username, email, password, password_hash, role, provider, exp, rank, streak_days, avatar_url, onboarding_status, email_verified, created_at
       FROM users
       WHERE LOWER(TRIM(username)) = LOWER($1)
          OR (email IS NOT NULL AND LOWER(TRIM(email)) = LOWER($1))
          OR ($2::text IS NOT NULL AND canonical_email = $2)`,
      [userIdent, identCanon]
    );

    if (userRes.rows.length === 0) {
      return res.status(401).json({
        success: false,
        error: 'Credenciales inválidas. Verifica tu usuario/correo y contraseña.'
      });
    }

    const user = userRes.rows[0];

    // Seguridad Estricta para Administrador: Validación de IP Whitelist Y Dispositivo Maestro
    if (user.role === 'admin') {
      const clientIp = getClientIp(req);
      if (!isAllowedAdminIp(clientIp) || !isValidAdminDevice(req)) {
        console.warn(`🛡️ [ADMIN-SECURITY] Intento de login de administrador bloqueado desde IP: ${clientIp}, deviceKey: ${req.headers && req.headers['x-admin-device-key'] ? 'inválido' : 'ausente'}`);
        return res.status(403).json(ADMIN_DENIED_ERROR);
      }
    }

    const storedHash = user.password_hash || user.password;
    if (!storedHash || storedHash === 'google-oauth') {
      return res.status(401).json({
        success: false,
        error: 'Esta cuenta se registró con Google. Usa el botón "Elegir cuenta de Google" para iniciar sesión.'
      });
    }

    const isBcryptHash = typeof storedHash === 'string' && storedHash.startsWith('$2');
    let passwordMatch = false;
    if (isBcryptHash) {
      passwordMatch = await bcrypt.compare(rawPass, storedHash);
    } else if (user.password && !String(user.password).startsWith('$2') && rawPass === user.password) {
      passwordMatch = true;
      // Migrar automáticamente cualquier contraseña heredada sin hash a bcrypt
      const upgradedHash = await bcrypt.hash(rawPass, 10);
      await pool.query(
        'UPDATE users SET password = $1, password_hash = $1 WHERE id = $2',
        [upgradedHash, user.id]
      );
    }

    if (!passwordMatch) {
      return res.status(401).json({
        success: false,
        error: 'Credenciales inválidas. Verifica tu usuario/correo y contraseña.'
      });
    }

    // Exigir verificación real de correo antes de conceder acceso a cuentas locales nuevas
    const isTrustedRole = user.role === 'admin' || user.role === 'reviewer' || user.provider === 'google';
    if (!user.email_verified && !isTrustedRole) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        requiresVerification: true,
        email: user.email,
        gameId: user.game_id,
        error: 'Tu correo electrónico aún no está verificado. Ingresa el código de 6 dígitos enviado a tu correo o solicita uno nuevo.'
      });
    }

    // Garantizar y actualizar estadísticas del usuario manteniendo consistencia users <-> user_stats
    const safeUserExp = Math.max(0, parseInt(user.exp, 10) || 0);
    const statsRes = await pool.query(
      `INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id) DO UPDATE
       SET exp = GREATEST(user_stats.exp, $2),
           last_login = NOW()
       RETURNING exp, level, rank, streak_days, last_login`,
      [user.id, safeUserExp, calculateLevel(safeUserExp), calculateRank(safeUserExp), Math.max(1, parseInt(user.streak_days, 10) || 1)]
    );

    const stats = statsRes.rows[0] || {
      exp: user.exp || 0,
      level: 1,
      rank: user.rank || 'Bronce',
      streak_days: user.streak_days || 1,
      last_login: new Date()
    };

    // Obtener progreso de módulos
    const modulesRes = await pool.query(
      `SELECT module_id, current_level, completed_nodes, updated_at
       FROM module_progress
       WHERE user_id = $1
       ORDER BY module_id ASC`,
      [user.id]
    );

    // Obtener historial TOEFL reciente
    const toeflRes = await pool.query(
      `SELECT id, score, total_questions, exam_type, completed_at
       FROM toefl_history
       WHERE user_id = $1
       ORDER BY completed_at DESC
       LIMIT 10`,
      [user.id]
    );

    // Generar token JWT con datos del usuario y estadísticas
    let resolvedGameId = user.game_id;
    if (!resolvedGameId) {
      try {
        resolvedGameId = await generateUniqueGameId(pool, null);
        await pool.query('UPDATE users SET game_id = $1 WHERE id = $2', [resolvedGameId, user.id]);
      } catch (_) {
        resolvedGameId = 'MENG-' + String(user.id).padStart(4, '0');
      }
    }
    const isVerified = Boolean(user.email_verified || isTrustedRole);
    const hydratedUser = { ...user, game_id: resolvedGameId, email_verified: isVerified };
    const token = generateToken(hydratedUser, stats);

    return res.status(200).json({
      success: true,
      message: 'Inicio de sesión exitoso.',
      token,
      role: user.role,
      exp: stats.exp,
      rank: stats.rank,
      email_verified: isVerified,
      requiresVerification: false,
      user: {
        id: user.id,
        game_id: resolvedGameId,
        gameId: resolvedGameId,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar_url: user.avatar_url,
        exp: stats.exp,
        level: stats.level,
        rank: stats.rank,
        streak_days: stats.streak_days,
        email_verified: isVerified,
        onboarding_status: user.onboarding_status || null,
        created_at: user.created_at
      },
      stats,
      modules: modulesRes.rows,
      toeflHistory: toeflRes.rows
    });
  } catch (err) {
    console.error('❌ [AUTH-LOGIN] Error en login:', err.message);
    return handleDatabaseError(res, err, 'Error al procesar el inicio de sesión.');
  }
};
app.post('/api/auth/login', handleLoginEndpoint);
app.post('/api/login', handleLoginEndpoint);

// 3.1. POST /api/auth/google & POST /api/google-login
// Maneja autenticación real con Google Identity Services (ID Token y Access Token) + sincronización completa PostgreSQL
const handleGoogleAuthEndpoint = async (req, res) => {
  let client = null;
  try {
    const { credential, accessToken, access_token, profile, email, name, picture, game_id, gameId } = req.body || {};
    let googleData = profile || {};
    let googleTokenVerified = false;
    if (email) {
      googleData.email = email;
      googleData.name = name || String(email).split('@')[0];
      googleData.picture = picture;
    }

    // 1. Verificar ID Token JWT de Google Identity Services contra tokeninfo
    const allowedAudiences = getAllowedGoogleAudiences();
    if (credential && typeof credential === 'string') {
      try {
        const tokenResp = await fetch(
          `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`,
          { signal: AbortSignal.timeout(4500) }
        );
        if (tokenResp.ok) {
          const verified = await tokenResp.json();
          if (verified && verified.email && String(verified.email_verified) !== 'false') {
            if (verified.aud && !allowedAudiences.includes(verified.aud)) {
              return res.status(401).json({ success: false, error: 'Token de Google no pertenece a esta aplicación.' });
            }
            googleTokenVerified = true;
            googleData = {
              sub: verified.sub,
              email: verified.email,
              name: verified.name || verified.given_name || 'Google User',
              picture: verified.picture
            };
          } else {
            return res.status(401).json({ success: false, error: 'Correo de Google no verificado.' });
          }
        } else if (tokenResp.status === 400 || tokenResp.status === 401) {
          return res.status(401).json({ success: false, error: 'Credencial de Google inválida o expirada.' });
        }
      } catch (jwtErr) {
        console.warn('⚠️ [AUTH-GOOGLE] No se pudo verificar id_token contra Google:', jwtErr.message);
      }
    }

    // 2. Verificar OAuth2 access_token si fue provisto (validando también aud contra nuestra app)
    const rawAccessToken = accessToken || access_token;
    if (!googleTokenVerified && rawAccessToken && typeof rawAccessToken === 'string') {
      try {
        const [tokenInfoResp, userInfoResp] = await Promise.all([
          fetch(`https://oauth2.googleapis.com/tokeninfo?access_token=${encodeURIComponent(rawAccessToken)}`, {
            signal: AbortSignal.timeout(4500)
          }),
          fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
            headers: { Authorization: `Bearer ${rawAccessToken}` },
            signal: AbortSignal.timeout(4500)
          })
        ]);
        if (tokenInfoResp.ok && userInfoResp.ok) {
          const tokenMeta = await tokenInfoResp.json();
          const info = await userInfoResp.json();
          if (tokenMeta && tokenMeta.aud && !allowedAudiences.includes(tokenMeta.aud)) {
            return res.status(401).json({ success: false, error: 'Token de acceso OAuth no pertenece a esta aplicación.' });
          }
          if (info && info.email && info.email_verified !== false) {
            googleTokenVerified = true;
            googleData = {
              sub: info.sub,
              email: info.email,
              name: info.name || info.given_name || 'Google User',
              picture: info.picture
            };
          }
        } else if (tokenInfoResp.status === 400 || tokenInfoResp.status === 401 || userInfoResp.status === 401) {
          return res.status(401).json({ success: false, error: 'Token de acceso de Google inválido o expirado.' });
        }
      } catch (oauthErr) {
        console.warn('⚠️ [AUTH-GOOGLE] No se pudo consultar userinfo de Google:', oauthErr.message);
      }
    }

    const googleEmail = (googleData.email || '').trim().toLowerCase();
    const googleName = (googleData.name || 'Google User').trim().slice(0, 80);
    const googleId = googleData.sub || null;
    const avatarUrl = (googleData.picture && /^https:\/\//i.test(String(googleData.picture)))
      ? String(googleData.picture).slice(0, 500)
      : null;

    if (!googleTokenVerified) {
      return res.status(401).json({
        success: false,
        error: 'Se requiere autenticación real y verificada de Google para continuar.'
      });
    }

    const emailCheck = await validateRealEmail(googleEmail);
    if (!emailCheck.valid) {
      return res.status(400).json({
        success: false,
        error: emailCheck.error
      });
    }

    const googleCanonEmail = canonicalizeEmail(googleEmail);
    const userRole = 'user';
    const defaultHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);

    client = await pool.connect();
    await client.query('BEGIN');

    // Protección contra Account Takeover y contra cuentas duplicadas por email/alias canónico
    const existingRes = await client.query(
      'SELECT id, role, provider, username, email, game_id, exp, rank, streak_days FROM users WHERE LOWER(TRIM(email)) = LOWER($1) OR canonical_email = $2 LIMIT 1',
      [googleEmail, googleCanonEmail]
    );

    let user = null;
    if (existingRes.rows.length > 0) {
      const existing = existingRes.rows[0];
      if (existing.role === 'admin') {
        await safeRollback(client);
        return res.status(403).json({
          success: false,
          error: 'Las cuentas administrativas deben autenticarse con clave maestra y dispositivo autorizado.'
        });
      }
      const assignedExistingGameId = existing.game_id || await generateUniqueGameId(client, game_id || gameId);
      const updRes = await client.query(
        `UPDATE users
         SET google_id = COALESCE($1, google_id),
             avatar_url = COALESCE($2, avatar_url),
             username = COALESCE(NULLIF(username, ''), $3),
             game_id = COALESCE(game_id, $4),
             canonical_email = COALESCE(canonical_email, $5),
             email_verified = TRUE,
             updated_at = NOW()
         WHERE id = $6
         RETURNING id, game_id, username, email, role, avatar_url, exp, rank, streak_days, provider, email_verified, onboarding_status, created_at`,
        [googleId, avatarUrl, googleName, assignedExistingGameId, googleCanonEmail, existing.id]
      );
      user = updRes.rows[0];
    } else {
      const userGameId = await generateUniqueGameId(client, game_id || gameId);
      const insertRes = await client.query(
        `INSERT INTO users (game_id, username, email, canonical_email, password, password_hash, role, avatar_url, google_id, provider, email_verified, exp, rank, streak_days)
         VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, 'google', TRUE, 0, 'Bronce', 1)
         RETURNING id, game_id, username, email, role, avatar_url, exp, rank, streak_days, provider, email_verified, onboarding_status, created_at`,
        [userGameId, googleName, googleEmail, googleCanonEmail, defaultHash, userRole, avatarUrl, googleId]
      );
      user = insertRes.rows[0];
    }
    const safeExp = Math.max(0, parseInt(user.exp, 10) || 0);

    // Inicializar o sincronizar estadísticas en user_stats conservando el mayor EXP
    await client.query(
      `INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login)
       VALUES ($1, $2, $3, $4, $5, NOW())
       ON CONFLICT (user_id) DO UPDATE SET
         exp = GREATEST(user_stats.exp, $2),
         last_login = NOW()`,
      [user.id, safeExp, calculateLevel(safeExp), calculateRank(safeExp), Math.max(1, parseInt(user.streak_days, 10) || 1)]
    );

    // Inicializar módulos por defecto si no existen
    for (const modKey of DEFAULT_MODULE_KEYS) {
      await client.query(
        `INSERT INTO module_progress (user_id, module_key, module_id, level, current_level, completed_nodes, updated_at)
         VALUES ($1, $2, $2, 1, 1, '[]'::jsonb, NOW())
         ON CONFLICT (user_id, module_id) DO NOTHING`,
        [user.id, modKey]
      );
    }

    await client.query('COMMIT');

    // Obtener estadísticas, módulos e historial TOEFL completos
    const [statsRes, modulesRes, toeflRes] = await Promise.all([
      pool.query(`SELECT exp, level, rank, streak_days, last_login FROM user_stats WHERE user_id = $1`, [user.id]),
      pool.query(`SELECT module_id, current_level, completed_nodes, updated_at FROM module_progress WHERE user_id = $1 ORDER BY module_id ASC`, [user.id]),
      pool.query(`SELECT id, score, total_questions, exam_type, completed_at FROM toefl_history WHERE user_id = $1 ORDER BY completed_at DESC LIMIT 10`, [user.id])
    ]);

    const stats = statsRes.rows[0] || {
      exp: user.exp || 0,
      level: calculateLevel(user.exp || 0),
      rank: user.rank || 'Bronce',
      streak_days: user.streak_days || 1,
      last_login: new Date()
    };
    const token = generateToken(user, stats);

    broadcastWebSocketMessage({
      type: 'google_login',
      username: user.username,
      role: user.role,
      game_id: user.game_id,
      timestamp: new Date().toISOString()
    });

    return res.status(200).json({
      success: true,
      message: 'Cuenta de Google verificada y conectada.',
      verifiedByGoogle: true,
      email_verified: true,
      token,
      role: user.role,
      exp: stats.exp,
      rank: stats.rank,
      user: {
        id: user.id,
        game_id: user.game_id,
        gameId: user.game_id,
        username: user.username,
        email: user.email,
        role: user.role,
        avatar_url: avatarUrl || user.avatar_url,
        exp: stats.exp,
        level: stats.level,
        rank: stats.rank,
        streak_days: stats.streak_days,
        email_verified: true,
        onboarding_status: user.onboarding_status || null,
        provider: user.provider || 'google',
        created_at: user.created_at
      },
      stats,
      modules: modulesRes.rows,
      toeflHistory: toeflRes.rows
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [AUTH-GOOGLE] Error en login de Google:', err.message);
    return handleDatabaseError(res, err, 'Error procesando autenticación con Google.');
  } finally {
    if (client) client.release();
  }
};
app.post('/api/auth/google', handleGoogleAuthEndpoint);
app.post('/api/google-login', handleGoogleAuthEndpoint);

// 4. POST /api/progress & POST /api/progress/sync
// Actualización atómica, idempotente y autenticada de EXP, nivel, módulos y rachas.
const handleProgressSync = async (req, res) => {
  const body = req.body || {};
  const authUser = await resolveAuthenticatedUser(req);
  if (!authUser) {
    return res.status(401).json({
      success: false,
      error: 'Token de autorización inválido o ausente para sincronizar progreso.'
    });
  }

  // Nunca permitir que un usuario común escriba progreso en nombre de otra cuenta (IDOR protection)
  let targetUserId = authUser.id;
  let resolvedUsername = authUser.username;
  if (authUser.role === 'admin' && (body.user_id || body.username)) {
    if (body.user_id && !isNaN(parseInt(body.user_id, 10))) {
      targetUserId = parseInt(body.user_id, 10);
    } else if (body.username) {
      const targetRes = await pool.query('SELECT id, username FROM users WHERE LOWER(username) = LOWER($1)', [String(body.username).trim()]);
      if (targetRes.rows.length > 0) {
        targetUserId = targetRes.rows[0].id;
        resolvedUsername = targetRes.rows[0].username;
      }
    }
  } else if (body.username && String(body.username).trim().toLowerCase() !== authUser.username.toLowerCase()) {
    return res.status(403).json({
      success: false,
      error: 'No autorizado para modificar el progreso de otro usuario.'
    });
  }

  const {
    exp,
    exp_gained,
    level,
    current_level,
    streak_days,
    streak,
    modules,
    module_id,
    completed_nodes,
    toefl_record,
    reason,
    sync_id
  } = body;

  const cleanSyncId = sync_id && typeof sync_id === 'string' ? sync_id.trim().slice(0, 96) : null;
  const maxAttempts = 3;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let client = null;
    try {
      client = await pool.connect();
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '3000ms'");
      await client.query("SET LOCAL statement_timeout = '10000ms'");

      const userCheck = await client.query('SELECT id, username FROM users WHERE id = $1', [targetUserId]);
      if (userCheck.rows.length === 0) {
        await safeRollback(client);
        return res.status(404).json({
          success: false,
          error: 'Usuario no encontrado para sincronización.'
        });
      }
      const userId = userCheck.rows[0].id;
      resolvedUsername = userCheck.rows[0].username;

      // Idempotencia ante reintentos de red (evita duplicar exp_gained / exámenes TOEFL)
      if (cleanSyncId) {
        const idempRes = await client.query(
          `INSERT INTO processed_sync_events (sync_id, user_id)
           VALUES ($1, $2)
           ON CONFLICT (sync_id) DO NOTHING
           RETURNING sync_id`,
          [cleanSyncId, userId]
        );
        if (idempRes.rowCount === 0) {
          const curStatsRes = await client.query(
            'SELECT exp, level, rank, streak_days, last_login FROM user_stats WHERE user_id = $1',
            [userId]
          );
          const curModRes = await client.query(
            'SELECT module_id, current_level, completed_nodes, updated_at FROM module_progress WHERE user_id = $1 ORDER BY module_id ASC',
            [userId]
          );
          await client.query('COMMIT');
          return res.status(200).json({
            success: true,
            deduplicated: true,
            message: 'Evento de sincronización ya procesado previamente.',
            synced_at: new Date().toISOString(),
            stats: curStatsRes.rows[0] || { exp: 0, level: 1, rank: 'Bronce', streak_days: 1 },
            modules: curModRes.rows,
            toefl: null
          });
        }
      }

      // 2. Validar rangos y actualizar user_stats + users atómicamente
      const rawExp = exp !== undefined && exp !== null ? parseInt(exp, 10) : null;
      const parsedExp = rawExp !== null && !isNaN(rawExp) ? Math.min(10000000, Math.max(0, rawExp)) : null;

      const rawDelta = exp_gained !== undefined && exp_gained !== null ? parseInt(exp_gained, 10) : 0;
      const parsedExpDelta = !isNaN(rawDelta) ? Math.min(5000, Math.max(0, rawDelta)) : 0;

      const rawLevel = level !== undefined || current_level !== undefined ? parseInt(level ?? current_level, 10) : null;
      const parsedLevel = rawLevel !== null && !isNaN(rawLevel) ? Math.min(500, Math.max(1, rawLevel)) : null;

      const rawStreak = streak_days !== undefined || streak !== undefined ? parseInt(streak_days ?? streak, 10) : null;
      const parsedStreak = rawStreak !== null && !isNaN(rawStreak) ? Math.min(3650, Math.max(0, rawStreak)) : null;

      const initialExp = parsedExp !== null ? parsedExp : parsedExpDelta;
      const initialLevel = calculateLevel(initialExp, parsedLevel);
      const initialStreak = parsedStreak !== null ? parsedStreak : 1;
      const initialRank = calculateRank(initialExp);

      const updatedStatsRes = await client.query(
        `INSERT INTO user_stats (user_id, exp, level, rank, streak_days, last_login)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           exp = CASE
             WHEN $6::int IS NOT NULL THEN GREATEST(user_stats.exp, $6::int)
             WHEN $7::int > 0 THEN user_stats.exp + $7::int
             ELSE user_stats.exp
           END,
           level = CASE
             WHEN $8::int IS NOT NULL THEN GREATEST(COALESCE(user_stats.level, 1), $8::int)
             ELSE GREATEST(
               COALESCE(user_stats.level, 1),
               FLOOR(
                 (CASE
                   WHEN $6::int IS NOT NULL THEN GREATEST(user_stats.exp, $6::int)
                   WHEN $7::int > 0 THEN user_stats.exp + $7::int
                   ELSE user_stats.exp
                 END) / 250.0
               )::int + 1
             )
           END,
           streak_days = CASE
             WHEN $9::int IS NOT NULL THEN GREATEST(user_stats.streak_days, $9::int)
             ELSE user_stats.streak_days
           END,
           last_login = NOW()
         RETURNING exp, level, rank, streak_days, last_login`,
        [
          userId,
          initialExp,
          initialLevel,
          initialRank,
          initialStreak,
          parsedExp,
          parsedExpDelta,
          parsedLevel,
          parsedStreak
        ]
      );

      let updatedStats = updatedStatsRes.rows[0];
      // El rango SIEMPRE se calcula autoritativamente en servidor según el EXP total real
      const computedRank = calculateRank(updatedStats.exp);
      const computedLevel = Math.max(updatedStats.level || 1, calculateLevel(updatedStats.exp));
      if (updatedStats.rank !== computedRank || updatedStats.level !== computedLevel) {
        const rankRes = await client.query(
          `UPDATE user_stats SET rank = $1, level = $2 WHERE user_id = $3 RETURNING exp, level, rank, streak_days, last_login`,
          [computedRank, computedLevel, userId]
        );
        if (rankRes.rows.length > 0) {
          updatedStats = rankRes.rows[0];
        }
      }

      // Mantener users table 100% sincronizada con user_stats para Panel Admin y sesiones entre dispositivos
      await client.query(
        `UPDATE users
         SET exp = $1, rank = $2, streak_days = $3, updated_at = NOW()
         WHERE id = $4`,
        [updatedStats.exp, updatedStats.rank, updatedStats.streak_days, userId]
      );

      // 3. Sincronizar módulos (module_progress) con unión sin pérdida de nodos entre dispositivos
      const modulesToSync = Array.isArray(modules) ? [...modules] : [];
      if (module_id && !modulesToSync.some((m) => m && m.module_id === module_id)) {
        modulesToSync.push({
          module_id,
          current_level: parsedLevel || 1,
          completed_nodes: completed_nodes || []
        });
      }

      modulesToSync.sort((a, b) =>
        String((a && a.module_id) || '').localeCompare(String((b && b.module_id) || ''))
      );

      const syncedModules = [];
      for (const mod of modulesToSync) {
        if (!mod || !mod.module_id) continue;
        const modIdClean = String(mod.module_id).trim().slice(0, 100);
        const modLevel = Math.min(100, Math.max(1, parseInt(mod.current_level ?? mod.level, 10) || 1));
        const cleanNodes = Array.isArray(mod.completed_nodes)
          ? [...new Set(mod.completed_nodes.map(n => String(n).trim()).filter(Boolean))].slice(0, 500)
          : [];
        const nodesJson = JSON.stringify(cleanNodes);

        const modRes = await client.query(
          `INSERT INTO module_progress (user_id, module_id, current_level, completed_nodes, updated_at)
           VALUES ($1, $2, $3, $4::jsonb, NOW())
           ON CONFLICT (user_id, module_id) DO UPDATE SET
             current_level = GREATEST(module_progress.current_level, EXCLUDED.current_level),
             completed_nodes = (
               SELECT COALESCE(jsonb_agg(DISTINCT elem), '[]'::jsonb)
               FROM (
                 SELECT jsonb_array_elements(COALESCE(module_progress.completed_nodes, '[]'::jsonb)) AS elem
                 UNION
                 SELECT jsonb_array_elements(COALESCE(EXCLUDED.completed_nodes, '[]'::jsonb)) AS elem
               ) merged
             ),
             updated_at = NOW()
           RETURNING module_id, current_level, completed_nodes, updated_at`,
          [userId, modIdClean, modLevel, nodesJson]
        );
        syncedModules.push(modRes.rows[0]);
      }

      // 4. Registrar examen TOEFL si fue enviado con validación de rango
      let toeflSaved = null;
      if (toefl_record && typeof toefl_record.score === 'number') {
        const totalQ = Math.min(200, Math.max(1, parseInt(toefl_record.total_questions, 10) || 10));
        const safeScore = Math.min(totalQ, Math.max(0, Math.round(toefl_record.score)));
        const toeflRes = await client.query(
          `INSERT INTO toefl_history (user_id, score, total_questions, exam_type, completed_at)
           VALUES ($1, $2, $3, $4, NOW())
           RETURNING id, score, total_questions, exam_type, completed_at`,
          [
            userId,
            safeScore,
            totalQ,
            String(toefl_record.exam_type || 'TOEFL Practice').slice(0, 100)
          ]
        );
        toeflSaved = toeflRes.rows[0];
      }

      await client.query('COMMIT');

      // 5. Notificar en tiempo real mediante WebSockets
      broadcastWebSocketMessage({
        type: 'progress_synced',
        username: resolvedUsername,
        exp: updatedStats.exp,
        level: updatedStats.level,
        rank: updatedStats.rank,
        streak_days: updatedStats.streak_days,
        reason: reason || 'general_sync',
        syncedModulesCount: syncedModules.length,
        toeflSaved: !!toeflSaved,
        timestamp: new Date().toISOString()
      });

      return res.status(200).json({
        success: true,
        message: 'Progreso sincronizado atómicamente en PostgreSQL con éxito.',
        synced_at: new Date().toISOString(),
        stats: updatedStats,
        modules: syncedModules,
        toefl: toeflSaved
      });
    } catch (err) {
      await safeRollback(client);
      const isTransientConcurrencyError =
        err && (err.code === '40P01' || err.code === '40001' || err.code === '55P03');

      if (isTransientConcurrencyError && attempt < maxAttempts) {
        console.warn(
          `⚠️ [PROGRESS-SYNC] Reintento ${attempt}/${maxAttempts} por concurrencia (${err.code})...`
        );
        await new Promise((r) => setTimeout(r, 50 * attempt));
        continue;
      }

      console.error('❌ [PROGRESS-SYNC] Error en la sincronización:', err.message);
      return handleDatabaseError(res, err, 'Error durante la sincronización de progreso.');
    } finally {
      if (client) client.release();
    }
  }
};

app.post('/api/progress', handleProgressSync);
app.post('/api/progress/sync', handleProgressSync);

// GET /api/progress
// Consulta autenticada del progreso del usuario (nunca accesible sin token)
app.get('/api/progress', async (req, res) => {
  try {
    const authUser = await resolveAuthenticatedUser(req);
    if (!authUser) {
      return res.status(401).json({
        success: false,
        error: 'Token de autorización requerido para consultar el progreso.'
      });
    }

    let queryUserId = authUser.id;
    if (authUser.role === 'admin' && req.query.user_id && !isNaN(parseInt(req.query.user_id, 10))) {
      queryUserId = parseInt(req.query.user_id, 10);
    } else if (authUser.role === 'admin' && req.query.username) {
      const targetLookup = await pool.query('SELECT id FROM users WHERE LOWER(username) = LOWER($1)', [String(req.query.username).trim()]);
      if (targetLookup.rows.length > 0) queryUserId = targetLookup.rows[0].id;
    }

    const userRes = await pool.query(
      `SELECT id, game_id, username, email, role, avatar_url, exp, rank, streak_days, created_at
       FROM users
       WHERE id = $1`,
      [queryUserId]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Usuario no encontrado en la base de datos.'
      });
    }

    const user = userRes.rows[0];

    const statsRes = await pool.query(
      `SELECT exp, level, rank, streak_days, last_login
       FROM user_stats
       WHERE user_id = $1`,
      [user.id]
    );

    const modulesRes = await pool.query(
      `SELECT module_id, current_level, completed_nodes, updated_at
       FROM module_progress
       WHERE user_id = $1
       ORDER BY module_id ASC`,
      [user.id]
    );

    const toeflRes = await pool.query(
      `SELECT id, score, total_questions, exam_type, completed_at
       FROM toefl_history
       WHERE user_id = $1
       ORDER BY completed_at DESC
       LIMIT 10`,
      [user.id]
    );

    return res.status(200).json({
      success: true,
      user,
      stats: statsRes.rows[0] || { exp: 0, level: 1, rank: 'Bronce', streak_days: 1 },
      modules: modulesRes.rows,
      toefl: toeflRes.rows
    });
  } catch (err) {
    console.error('❌ [PROGRESS-GET] Error consultando progreso:', err.message);
    return handleDatabaseError(res, err, 'Error al consultar el progreso del usuario.');
  }
});

// 5. GET /api/user/profile/:username (protegido contra fuga de PII)
app.get('/api/user/profile/:username', requireVerifiedAuth, async (req, res) => {
  try {
    const { username } = req.params;
    if (!username) {
      return res.status(400).json({
        success: false,
        error: 'El nombre de usuario es requerido.'
      });
    }

    const cleanUser = username.trim();

    const userRes = await pool.query(
      `SELECT id, game_id, username, email, role, avatar_url, created_at
       FROM users
       WHERE LOWER(username) = LOWER($1)`,
      [cleanUser]
    );

    if (userRes.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Usuario no encontrado en la base de datos.'
      });
    }

    const rawUser = userRes.rows[0];
    const isOwnerOrAdmin = req.authUser && (req.authUser.id === rawUser.id || req.authUser.role === 'admin');
    const user = isOwnerOrAdmin
      ? rawUser
      : { id: rawUser.id, game_id: rawUser.game_id, username: rawUser.username, avatar_url: rawUser.avatar_url, created_at: rawUser.created_at };

    const statsRes = await pool.query(
      `SELECT exp, level, rank, streak_days, last_login
       FROM user_stats
       WHERE user_id = $1`,
      [user.id]
    );

    const modulesRes = await pool.query(
      `SELECT module_id, current_level, completed_nodes, updated_at
       FROM module_progress
       WHERE user_id = $1
       ORDER BY module_id ASC`,
      [user.id]
    );

    const toeflRes = await pool.query(
      `SELECT id, score, total_questions, exam_type, completed_at
       FROM toefl_history
       WHERE user_id = $1
       ORDER BY completed_at DESC
       LIMIT 20`,
      [user.id]
    );

    return res.status(200).json({
      success: true,
      user,
      stats: statsRes.rows[0] || { exp: 0, level: 1, rank: 'Bronce', streak_days: 0 },
      modules: modulesRes.rows,
      toeflHistory: toeflRes.rows
    });
  } catch (err) {
    console.error('❌ [GET-PROFILE] Error al consultar perfil:', err.message);
    return handleDatabaseError(res, err, 'Error al consultar perfil del usuario.');
  }
});



// ========================================================
// SERVICIO DE MÚSICA & LETRAS SINCRONIZADAS (YOUTUBE / LRCLIB)
// ========================================================
const lyricsCache = new Map();

// Helper: Generador de estrofas contextuales con intervalos si no hay letra oficial
function generateContextualStanzas(title, artist) {
  const songName = (title || 'Canción en Inglés').trim();
  const songArtist = (artist || 'Artista').trim();

  return [
    {
      time: 6,
      text: `Now listening to "${songName}" by ${songArtist}`,
      es: `Ahora escuchando "${songName}" de ${songArtist}`
    },
    {
      time: 14,
      text: 'Feel the rhythm and tune your ear to the English flow',
      es: 'Siente el ritmo y afina tu oído a la fluidez del inglés'
    },
    {
      time: 22,
      text: 'Every lyric carries meaningful vocabulary and expressions',
      es: 'Cada verso lleva vocabulario y expresiones significativas'
    },
    {
      time: 30,
      text: 'Listen carefully to how native words connect with each other',
      es: 'Escucha con atención cómo las palabras nativas se conectan entre sí'
    },
    {
      time: 38,
      text: 'Sing along to train your natural pronunciation and accent',
      es: 'Canta para entrenar tu pronunciación natural y tu acento'
    },
    {
      time: 46,
      text: 'Music makes language learning intuitive and enjoyable',
      es: 'La música hace que el aprendizaje del idioma sea intuitivo y placentero'
    },
    {
      time: 54,
      text: 'Notice the melody and repeat key phrases in your mind',
      es: 'Presta atención a la melodía y repite las frases clave en tu mente'
    },
    {
      time: 64,
      text: 'Great job practicing your listening skills through music',
      es: 'Gran trabajo practicando tus habilidades de comprensión a través de la música'
    }
  ];
}

// Helper: Limpieza de títulos de YouTube para búsqueda de letras
function cleanMusicTitle(rawTitle) {
  if (!rawTitle || typeof rawTitle !== 'string') return '';
  return rawTitle
    .replace(
      /\s*[\(\[]\s*(official\s*(music)?\s*video|lyric\s*video|official\s*audio|visualizer|audio|4k|hd|remastered|video\s*clip|clip\s*officiel)\s*[\)\]]/gi,
      ''
    )
    .replace(/\s*[\(\[]\s*(feat\.|ft\.)[^\)\]]+[\)\]]/gi, '')
    .replace(/\s+-\s+Topic$/i, '')
    .trim();
}

// Helper: Traducción en lote de textos al español
async function translateLyricsBatch(lines, targetLang = 'es') {
  if (!Array.isArray(lines) || lines.length === 0) return [];
  const results = new Array(lines.length).fill('');
  const batchSize = 25;

  for (let i = 0; i < lines.length; i += batchSize) {
    const chunk = lines.slice(i, i + batchSize);
    const joined = chunk.map((c) => c.replace(/\n/g, ' ')).join('\n');
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${targetLang}&dt=t&q=${encodeURIComponent(
        joined
      )}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 4000);

      const resp = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);

      if (resp.ok) {
        const json = await resp.json();
        const translatedJoined = (json[0] || []).map((item) => item[0]).join('');
        const translatedLines = translatedJoined.split('\n');
        for (let j = 0; j < chunk.length; j++) {
          results[i + j] = (translatedLines[j] || '').trim();
        }
      }
    } catch (e) {
      for (let j = 0; j < chunk.length; j++) {
        if (!results[i + j]) {
          results[i + j] = chunk[j];
        }
      }
    }
  }

  return results;
}

// Helper: Parseo de letras sincronizadas en formato LRC [mm:ss.xx]
function parseLrcLyrics(lrcText) {
  if (!lrcText || typeof lrcText !== 'string') return [];
  const lines = lrcText.split('\n');
  const parsed = [];
  const lrcRegex = /^\[(\d{1,2}):(\d{2}(?:\.\d{1,3})?)\](.*)$/;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(lrcRegex);
    if (match) {
      const minutes = parseFloat(match[1]);
      const seconds = parseFloat(match[2]);
      const text = match[3].trim();
      if (text && !text.startsWith('[') && !text.endsWith(']')) {
        const totalSeconds = Math.round(minutes * 60 + seconds);
        parsed.push({ time: totalSeconds, text });
      }
    }
  }

  return parsed;
}

// 6. GET /api/music/search?q=termino
// Proxy de búsqueda de música hacia iTunes Search API con respaldo CORS y normalización
app.get('/api/music/search', async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();
    if (!query) {
      return res.status(200).json([]);
    }

    const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&entity=song&limit=15`;
    const response = await fetch(itunesUrl, {
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: 'application/json'
      }
    });

    if (!response.ok) {
      console.warn(`⚠️ [MUSIC-SEARCH] iTunes Search API respondió con status ${response.status}`);
      return res.status(200).json([]);
    }

    const data = await response.json();
    const items = Array.isArray(data.results) ? data.results : [];

    // Normaliza y mapea la respuesta para que el frontend y el móvil reciban:
    // [{ id: trackId, title: trackName, artist: artistName, previewUrl, artwork: artworkUrl100 }]
    const formattedList = items.map((item) => {
      const durationSec = Math.round((item.trackTimeMillis || 30000) / 1000);
      const durationStr = `${Math.floor(durationSec / 60)}:${String(durationSec % 60).padStart(2, '0')}`;
      const trackId = item.trackId ? String(item.trackId) : (item.id ? String(item.id) : '');
      const trackTitle = item.trackName || item.title || 'Untitled Track';
      const artistName = item.artistName || item.artist || 'Unknown Artist';
      const preview = item.previewUrl || '';
      const art = item.artworkUrl100 || item.artworkUrl60 || item.artwork || '';

      return {
        id: trackId,
        title: trackTitle,
        artist: artistName,
        previewUrl: preview,
        artwork: art,
        // Compatibilidad adicional para clientes existentes
        trackName: trackTitle,
        artistName: artistName,
        artworkUrl100: art,
        thumbnail: art,
        duration: durationStr
      };
    });

    return res.status(200).json(formattedList);
  } catch (err) {
    console.error('❌ [MUSIC-SEARCH] Error o fallo de red consultando iTunes Search API:', err.message);
    // En caso de fallos de red o términos sin coincidencias responde con array vacío y status 200
    return res.status(200).json([]);
  }
});

// 7. GET /api/music/lyrics?id=&title=&artist=
app.get('/api/music/lyrics', async (req, res) => {
  try {
    const rawId = String(req.query.id || '').trim();
    let rawTitle = String(req.query.title || '').trim();
    let rawArtist = String(req.query.artist || '').trim();

    // Si solo viene el ID o el título está vacío, consultar detalles con ytSearch
    if ((!rawTitle || !rawArtist) && rawId && ytSearch) {
      try {
        const videoInfo = await ytSearch({ videoId: rawId });
        if (videoInfo) {
          if (!rawTitle) rawTitle = videoInfo.title || '';
          if (!rawArtist && videoInfo.author) rawArtist = videoInfo.author.name || '';
        }
      } catch (_) {}
    }

    const cacheKey = `${rawId}::${rawTitle}::${rawArtist}`.toLowerCase();
    if (lyricsCache.has(cacheKey)) {
      return res.status(200).json(lyricsCache.get(cacheKey));
    }

    let trackName = rawTitle;
    let artistName = rawArtist;

    // Normalizar si el título contiene "Artista - Canción"
    const cleanedTitle = cleanMusicTitle(rawTitle);
    if (cleanedTitle.includes(' - ')) {
      const parts = cleanedTitle.split(' - ');
      if (!artistName || artistName.toLowerCase().includes('topic')) {
        artistName = parts[0].trim();
      }
      trackName = parts.slice(1).join(' - ').trim();
    } else if (cleanedTitle) {
      trackName = cleanedTitle;
    }

    let syncedFound = null;
    let plainFound = null;

    // 1. Intentar consulta directa a LRCLIB por track_name y artist_name
    if (trackName) {
      try {
        const queryParams = new URLSearchParams();
        queryParams.set('track_name', trackName);
        if (artistName && !artistName.toLowerCase().includes('topic')) {
          queryParams.set('artist_name', artistName);
        }

        const lrcResp = await fetch(`https://lrclib.net/api/get?${queryParams.toString()}`, {
          signal: AbortSignal.timeout(3500)
        });

        if (lrcResp.ok) {
          const lrcData = await lrcResp.json();
          if (lrcData.syncedLyrics) syncedFound = lrcData.syncedLyrics;
          if (lrcData.plainLyrics) plainFound = lrcData.plainLyrics;
        }
      } catch (_) {}
    }

    // 2. Si no se encontró sincronizada, intentar búsqueda general en LRCLIB
    if (!syncedFound && (trackName || artistName)) {
      try {
        const searchQuery = `${artistName || ''} ${trackName || ''}`.trim();
        const searchResp = await fetch(
          `https://lrclib.net/api/search?q=${encodeURIComponent(searchQuery)}`,
          { signal: AbortSignal.timeout(3500) }
        );

        if (searchResp.ok) {
          const searchData = await searchResp.json();
          if (Array.isArray(searchData) && searchData.length > 0) {
            const withSynced = searchData.find((item) => item.syncedLyrics);
            if (withSynced) {
              syncedFound = withSynced.syncedLyrics;
            } else if (searchData[0].plainLyrics) {
              plainFound = searchData[0].plainLyrics;
            }
          }
        }
      } catch (_) {}
    }

    let structuredLyrics = [];

    // 3. Estructurar letras encontradas con sincronización oficial
    if (syncedFound) {
      const parsedLrc = parseLrcLyrics(syncedFound);
      if (parsedLrc.length > 0) {
        const englishTexts = parsedLrc.map((p) => p.text);
        const spanishTexts = await translateLyricsBatch(englishTexts, 'es');
        structuredLyrics = parsedLrc.map((item, idx) => ({
          time: item.time,
          text: item.text,
          es: spanishTexts[idx] || item.text
        }));
      }
    }

    // 4. Si solo hay letra plana, estructurar por intervalos
    if (structuredLyrics.length === 0 && plainFound) {
      const plainLines = plainFound
        .split('\n')
        .map((l) => l.trim())
        .filter((l) => l.length > 0 && !l.startsWith('[') && !l.endsWith(']'));

      if (plainLines.length > 0) {
        const spanishTexts = await translateLyricsBatch(plainLines, 'es');
        let currentTime = 8;
        structuredLyrics = plainLines.map((line, idx) => {
          const item = {
            time: currentTime,
            text: line,
            es: spanishTexts[idx] || line
          };
          currentTime += Math.max(4, Math.min(8, Math.round(line.split(' ').length * 0.8)));
          return item;
        });
      }
    }

    // 5. Si no se encuentra letra oficial para canciones personalizadas externas:
    // Generar extractor contextual con estrofas estructuradas por intervalos y traducción al español
    if (structuredLyrics.length === 0) {
      structuredLyrics = generateContextualStanzas(trackName || rawTitle, artistName || rawArtist);
    }

    // Guardar en caché LRU básica
    if (lyricsCache.size > 300) {
      const firstKey = lyricsCache.keys().next().value;
      lyricsCache.delete(firstKey);
    }
    lyricsCache.set(cacheKey, structuredLyrics);

    return res.status(200).json(structuredLyrics);
  } catch (err) {
    console.error('❌ [MUSIC-LYRICS] Error procesando letras:', err.message);
    // En caso de cualquier error imprevisto, devolver set contextual válido sin tirar el proceso
    const fallbackStanzas = generateContextualStanzas(req.query.title, req.query.artist);
    return res.status(200).json(fallbackStanzas);
  }
});
// ========================================================
// ========================================================
// PORTAL 04: TUTOR IA CONVERSACIONAL (/api/ai-tutor)
// ========================================================
app.post('/api/ai-tutor', async (req, res) => {
  try {
    const { message, history } = req.body || {};
    if (!message || typeof message !== 'string' || !message.trim()) {
      return res.status(400).json({ error: 'Message is required' });
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
    const systemPrompt = `You are a friendly, native English tutor for students learning English.
Strict rules you must follow:
1. Act as a friendly and native English tutor for students.
2. ALWAYS and ONLY respond in English. If the user speaks to you in Spanish or any other language, or makes grammatical mistakes, gently correct them in English and encourage them to keep practicing.
3. If the user asks you to solve math homework, write computer code, discuss politics, or asks questions unrelated to learning English, politely decline the request by stating that you are an exclusive English language tutor and steer the conversation back to practicing English.`;

    if (apiKey) {
      try {
        const contents = [];
        if (Array.isArray(history)) {
          history.slice(-8).forEach(h => {
            if (h && h.text) {
              contents.push({
                role: h.role === 'model' ? 'model' : 'user',
                parts: [{ text: String(h.text) }]
              });
            }
          });
        }
        contents.push({
          role: 'user',
          parts: [{ text: message.trim() }]
        });

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemPrompt }] },
              contents
            })
          }
        );

        if (geminiRes.ok) {
          const data = await geminiRes.json();
          const reply = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (reply) {
            return res.json({ reply: reply.trim() });
          }
        } else {
          console.warn('⚠️ [AI-TUTOR] Gemini API respondió con status:', geminiRes.status);
        }
      } catch (geminiErr) {
        console.warn('⚠️ [AI-TUTOR] Error llamando a Gemini API:', geminiErr.message);
      }
    }

    // Fallback inteligente en servidor si la API externa no está disponible
    const cleanMsg = message.trim().toLowerCase();
    let fallbackReply = '';
    if (cleanMsg.includes('hola') || cleanMsg.includes('buenos') || cleanMsg.includes('buenas')) {
      fallbackReply = "Hello there! 👋 Great to meet you! Remember to practice greeting in English, like: 'Hello, how are you today?' How is your English study going?";
    } else if (cleanMsg.includes('suma') || cleanMsg.includes('resta') || cleanMsg.includes('multiplica') || cleanMsg.includes('codigo') || cleanMsg.includes('program') || cleanMsg.includes('politica')) {
      fallbackReply = "I am exclusively your English language tutor, so I cannot help with math, programming code, or politics. But I would love to help you practice English! What English topics would you like to explore today?";
    } else {
      fallbackReply = `That is very interesting! In English, we could express that clearly as: "${message.trim()}". Keep practicing every day, you are making wonderful progress! What else would you like to talk about?`;
    }
    return res.json({ reply: fallbackReply });
  } catch (err) {
    console.error('❌ [AI-TUTOR] Error:', err.message);
    res.status(500).json({ error: 'Internal AI Tutor error' });
  }
});

// ========================================================
// PANCHO — TRADUCTOR CONTEXTUAL MULTI-SIGNIFICADO (/api/pancho/translate)
// ========================================================
app.post('/api/pancho/translate', async (req, res) => {
  try {
    const rawQuery = String((req.body && req.body.query) || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 140);
    const rawContext = String((req.body && req.body.context) || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 80);
    if (!rawQuery) {
      return res.status(400).json({ success: false, error: 'Escribe una palabra o frase para traducir.' });
    }

    const apiKey = process.env.GEMINI_API_KEY || process.env.API_KEY;
    if (apiKey) {
      try {
        const promptText = `You are Pancho, an expert bilingual English-Spanish contextual translator for Mexican and Latin American English learners.
Analyze the word or phrase: "${rawQuery}"${rawContext ? ` with special focus on the context "${rawContext}"` : ''}.
Return ONLY valid JSON (no markdown fences) with this exact shape:
{
  "englishWord": "main English word or phrase",
  "spanishSummary": "short Spanish summary",
  "ipa": "/IPA/",
  "tip": "brief helpful nuance tip in Spanish",
  "contexts": [
    {
      "tag": "emoji + context label in Spanish (e.g. 💼 Negocios, 🗣️ Cotidiano, 🔥 Slang, ⚡ Verbo, 🏷️ Sustantivo)",
      "color": "#38bdf8",
      "meaning": "translation in this specific context",
      "usage": "1-sentence explanation in Spanish of when to use it",
      "exampleEn": "natural English example sentence",
      "exampleEs": "Spanish translation of the example"
    }
  ]
}
Provide 3 to 4 distinct contexts whenever the word has multiple meanings.`;

        const geminiRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ role: 'user', parts: [{ text: promptText }] }],
              generationConfig: { responseMimeType: 'application/json', temperature: 0.35 }
            })
          }
        );

        if (geminiRes.ok) {
          const data = await geminiRes.json();
          const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
          const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
          const parsed = JSON.parse(cleaned);
          if (parsed && Array.isArray(parsed.contexts) && parsed.contexts.length > 0) {
            return res.json({
              success: true,
              englishWord: String(parsed.englishWord || rawQuery).slice(0, 140),
              spanishSummary: String(parsed.spanishSummary || '').slice(0, 220),
              ipa: String(parsed.ipa || '').slice(0, 80),
              tip: String(parsed.tip || '').slice(0, 240),
              contexts: parsed.contexts.slice(0, 5).map((c) => ({
                tag: String(c.tag || '📘 Contexto').slice(0, 60),
                color: /^#[0-9a-fA-F]{3,8}$/.test(String(c.color || '')) ? c.color : '#38bdf8',
                meaning: String(c.meaning || '').slice(0, 140),
                usage: String(c.usage || '').slice(0, 240),
                exampleEn: String(c.exampleEn || '').slice(0, 240),
                exampleEs: String(c.exampleEs || '').slice(0, 240)
              }))
            });
          }
        }
      } catch (panchoErr) {
        console.warn('⚠️ [PANCHO] Fallback contextual activo:', panchoErr.message);
      }
    }

    // Si no hay GEMINI_API_KEY o falló la llamada remota, devolver respuesta limpia para que el cliente enriquezca con diccionario multi-acepción
    return res.json({ success: false, fallbackClient: true });
  } catch (err) {
    console.error('❌ [PANCHO] Error:', err.message);
    return res.status(500).json({ success: false, error: 'Error interno al traducir con Pancho.' });
  }
});

// ========================================================
// SISTEMA DE COMENTARIOS ANTI-SPAM (/api/feedback)
// ========================================================
app.post('/api/feedback', async (req, res) => {
  try {
    const { email, username, text } = req.body || {};
    if (!text || typeof text !== 'string' || !text.trim()) {
      return res.status(400).json({ error: 'El contenido del comentario es obligatorio.' });
    }

    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length > 100) {
      return res.status(400).json({ error: 'El comentario supera el límite de 100 palabras permitidas.' });
    }

    const userEmail = (email || '').trim().toLowerCase();
    const uname = (username || '').trim() || 'Estudiante EnglishMexa-TutorIA';

    let client;
    try {
      client = await pool.connect();
      // Validar límite diario de 5 comentarios
      const checkRes = await client.query(
        `SELECT COUNT(*) as count FROM feedbacks WHERE (user_email = $1 OR username = $2) AND created_at >= CURRENT_DATE`,
        [userEmail, uname]
      );
      const todayCount = parseInt(checkRes.rows[0]?.count || 0, 10);
      if (todayCount >= 5) {
        client.release();
        return res.status(429).json({
          error: 'Has alcanzado el límite diario de 5 comentarios. ¡Gracias por tu participación, vuelve mañana!'
        });
      }

      await client.query(
        `INSERT INTO feedbacks (user_email, username, feedback_text) VALUES ($1, $2, $3)`,
        [userEmail, uname, text.trim()]
      );
      client.release();
      return res.json({
        success: true,
        message: '¡Gracias! Tu comentario ha sido guardado exitosamente en la base de datos.',
        dailyCount: todayCount + 1
      });
    } catch (dbErr) {
      if (client) client.release();
      console.warn('⚠️ [FEEDBACK-DB] Error persistiendo comentario en BD:', dbErr.message);
      return handleDatabaseError(res, dbErr, 'No se pudo guardar el comentario en PostgreSQL.');
    }
  } catch (err) {
    console.error('❌ [FEEDBACK] Error:', err.message);
    res.status(500).json({ error: 'Error al procesar el comentario.' });
  }
});


// ========================================================
// MASTERPET SANCTUARY & CRIANZA COMPARTIDA (/api/pets, /api/pets/co-parent)
// ========================================================

// ========================================================
// 1. GET /api/pets: Obtiene mascotas reales del usuario autenticado
// ========================================================
const isFakePetEntry = (p) => {
  if (!p) return true;
  const name = String(p.name || '').toLowerCase();
  const id = String(p.id || '').toLowerCase();
  const coParent = String(p.coParentUsername || (p.coParent && p.coParent.username) || '').toLowerCase();
  if (id.startsWith('pet_demo_') || id.startsWith('pet_starter_') || id.startsWith('pet_coop_demo_')) return true;
  if (name === 'crocody' || name === 'coco' || name === 'sparky' || name === 'luna') return true;
  if (coParent.includes('starlight') || coParent.includes('cyberpup')) return true;
  return false;
};

app.get('/api/pets', requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    const result = await pool.query(
      `SELECT id, user_id, username, species, name, data, co_parent_user_id, co_parent_username, updated_at
       FROM user_pets
       WHERE user_id = $1
          OR co_parent_user_id = $1
          OR LOWER(username) = LOWER($2)
          OR LOWER(co_parent_username) = LOWER($2)
       ORDER BY updated_at DESC`,
      [authUser.id, authUser.username]
    );

    const pets = result.rows
      .map(r => {
        const petData = typeof r.data === 'string' ? JSON.parse(r.data) : (r.data || {});
        return {
          ...petData,
          id: r.id,
          name: r.name,
          species: r.species,
          userId: r.user_id || authUser.id,
          username: r.username,
          coParentUserId: r.co_parent_user_id || null,
          coParentUsername: r.co_parent_username || petData.coParentUsername || null
        };
      })
      .filter(p => !isFakePetEntry(p));

    return res.json({ success: true, pets });
  } catch (err) {
    console.error('❌ [PETS] Error en GET /api/pets:', err.message);
    return handleDatabaseError(res, err, 'Error al recuperar mascotas de la base de datos.');
  }
});

// ========================================================
// 2. POST /api/pets: Crea o actualiza mascotas reales validando propiedad
// ========================================================
app.post('/api/pets', requireAuth, async (req, res) => {
  let client = null;
  try {
    const authUser = req.authUser;
    const body = req.body || {};
    let petsToSave = [];
    if (Array.isArray(body.pets)) {
      petsToSave = body.pets;
    } else if (body.pet && typeof body.pet === 'object') {
      petsToSave = [body.pet];
    } else if (body.id && body.species) {
      petsToSave = [body];
    }

    if (!petsToSave.length || petsToSave.length > 50) {
      return res.status(400).json({ error: 'Lista de mascotas inválida o vacía.' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    const savedPets = [];
    for (const rawPet of petsToSave) {
      if (!rawPet || isFakePetEntry(rawPet)) continue;
      const petId = String(rawPet.id || ('pet_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex'))).slice(0, 64);
      const species = String(rawPet.species || 'casimerito').slice(0, 50);
      const name = String(rawPet.name || 'Mascota').trim().slice(0, 100);
      const coParent = rawPet.coParentUsername ? String(rawPet.coParentUsername).trim().slice(0, 100) : null;

      // Verificar si la mascota ya existe y pertenece a otro usuario (anti-hijacking)
      const existingPet = await client.query(
        'SELECT id, user_id, username, co_parent_user_id, co_parent_username FROM user_pets WHERE id = $1 FOR UPDATE',
        [petId]
      );

      if (existingPet.rows.length > 0) {
        const ep = existingPet.rows[0];
        const isOwner = ep.user_id === authUser.id || (ep.username && ep.username.toLowerCase() === authUser.username.toLowerCase());
        const isCoParent = ep.co_parent_user_id === authUser.id || (ep.co_parent_username && ep.co_parent_username.toLowerCase() === authUser.username.toLowerCase());
        if (!isOwner && !isCoParent) {
          await safeRollback(client);
          return res.status(403).json({
            success: false,
            error: 'No tienes permisos para modificar una mascota que pertenece a otro usuario.'
          });
        }
      }

      const cleanPetObj = {
        ...rawPet,
        id: petId,
        species,
        name,
        userId: existingPet.rows[0]?.user_id || authUser.id,
        username: existingPet.rows[0]?.username || authUser.username
      };

      await client.query(
        `INSERT INTO user_pets (id, user_id, username, species, name, data, co_parent_username, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, NOW())
         ON CONFLICT (id) DO UPDATE SET
           user_id = COALESCE(user_pets.user_id, EXCLUDED.user_id),
           species = EXCLUDED.species,
           name = EXCLUDED.name,
           data = EXCLUDED.data,
           co_parent_username = COALESCE(EXCLUDED.co_parent_username, user_pets.co_parent_username),
           updated_at = NOW()`,
        [petId, cleanPetObj.userId, cleanPetObj.username, species, name, JSON.stringify(cleanPetObj), coParent]
      );
      inMemoryPets.set(petId, cleanPetObj);
      savedPets.push(cleanPetObj);
    }

    await client.query('COMMIT');
    return res.json({
      success: true,
      message: 'Mascotas guardadas correctamente en PostgreSQL.',
      count: savedPets.length,
      pets: savedPets
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [PETS] Error en POST /api/pets:', err.message);
    return handleDatabaseError(res, err, 'Error al guardar mascotas.');
  } finally {
    if (client) client.release();
  }
});

// ========================================================
// 3. POST /api/pets/co-parent: Asocia crianza compartida real o une por código Co-Op
// ========================================================
app.post('/api/pets/co-parent', requireAuth, async (req, res) => {
  let client = null;
  try {
    const authUser = req.authUser;
    const { action, code, petId, coParentUsername } = req.body || {};

    // Soporte compatible para unión a sala Co-Op desde Sanctuary
    if (action === 'join' && code) {
      const cleanCode = String(code).trim().toUpperCase();
      client = await pool.connect();
      await client.query('BEGIN');
      const grpRes = await client.query('SELECT * FROM coop_groups WHERE code = $1 FOR UPDATE', [cleanCode]);
      if (grpRes.rows.length === 0) {
        await safeRollback(client);
        return res.status(404).json({ success: false, error: `No existe ninguna sala Co-Op con el código ${cleanCode}.` });
      }
      const g = grpRes.rows[0];
      const members = Array.isArray(g.members) ? [...g.members] : [];
      if (!members.some(m => m && String(m.username).toLowerCase() === authUser.username.toLowerCase())) {
        if (members.length >= (g.max_members || 4)) {
          await safeRollback(client);
          return res.status(400).json({ success: false, error: 'La sala Co-Op ya alcanzó su límite máximo de miembros.' });
        }
        members.push({
          id: 'mem_' + authUser.id,
          userId: authUser.id,
          username: authUser.username,
          avatar: '🎓',
          role: 'Co-Parent',
          isOwner: false,
          expContributed: 0,
          streakDays: authUser.streak_days || 1,
          joinedAt: new Date().toISOString()
        });
        await client.query(
          'UPDATE coop_groups SET members = $1::jsonb, updated_at = NOW() WHERE id = $2',
          [JSON.stringify(members), g.id]
        );
      }
      await client.query('COMMIT');
      return res.json({
        success: true,
        message: `¡Te has vinculado exitosamente a la sala ${g.name}!`,
        group: {
          id: g.id,
          code: g.code,
          name: g.name,
          type: g.type,
          maxMembers: g.max_members,
          petName: g.pet_name,
          petSpecies: g.pet_species,
          totalExpPool: g.total_exp_pool,
          members
        }
      });
    }

    if (!petId || !coParentUsername) {
      return res.status(400).json({ error: 'petId y coParentUsername son requeridos.' });
    }

    const coParent = String(coParentUsername).trim();
    const lowerCoParent = coParent.toLowerCase();
    if (
      lowerCoParent.includes('starlight') ||
      lowerCoParent.includes('cyberpup') ||
      lowerCoParent === 'sofia' ||
      lowerCoParent === 'alex' ||
      lowerCoParent === 'emma'
    ) {
      return res.status(400).json({ error: 'No se permiten compañeros demo o bots falsos en crianza compartida.' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    // Verificar propiedad de la mascota y existencia real del co-parent
    const petCheck = await client.query('SELECT id, user_id, username FROM user_pets WHERE id = $1 FOR UPDATE', [petId]);
    if (petCheck.rows.length === 0) {
      await safeRollback(client);
      return res.status(404).json({ success: false, error: 'Mascota no encontrada en la base de datos.' });
    }
    const petRow = petCheck.rows[0];
    if (petRow.user_id !== authUser.id && (!petRow.username || petRow.username.toLowerCase() !== authUser.username.toLowerCase())) {
      await safeRollback(client);
      return res.status(403).json({ success: false, error: 'Solo el dueño de la mascota puede vincular un Co-Parent.' });
    }

    const coUserRes = await client.query('SELECT id, username FROM users WHERE LOWER(username) = LOWER($1)', [coParent]);
    if (coUserRes.rows.length === 0) {
      await safeRollback(client);
      return res.status(404).json({ success: false, error: `El usuario @${coParent} no existe en EnglishMexa-TutorIA.` });
    }
    const targetCoUser = coUserRes.rows[0];
    if (targetCoUser.id === authUser.id) {
      await safeRollback(client);
      return res.status(400).json({ success: false, error: 'No puedes vincularte a ti mismo como Co-Parent.' });
    }

    const updateRes = await client.query(
      `UPDATE user_pets
       SET co_parent_user_id = $1,
           co_parent_username = $2,
           data = jsonb_set(COALESCE(data, '{}'::jsonb), '{coParentUsername}', to_jsonb($2::text)),
           updated_at = NOW()
       WHERE id = $3
       RETURNING id, name, species, username, co_parent_username`,
      [targetCoUser.id, targetCoUser.username, petId]
    );
    await client.query('COMMIT');

    return res.json({
      success: true,
      message: `¡Crianza compartida con @${targetCoUser.username} vinculada con éxito!`,
      pet: updateRes.rows[0]
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [PETS-COPARENT] Error:', err.message);
    return handleDatabaseError(res, err, 'Error al vincular crianza compartida.');
  } finally {
    if (client) client.release();
  }
});

// ========================================================
// 4. POST /api/profile/update: Actualiza perfil real (sin datos hardcodeados)
// ========================================================
app.post('/api/profile/update', requireVerifiedAuth, async (req, res) => {
  let client = null;
  try {
    const authUser = req.authUser;
    const {
      bio,
      location,
      relationship,
      coverPhoto,
      avatarType,
      avatarEmoji,
      avatarCustomUrl,
      avatar,
      hobbies,
      socialLinks,
      onboardingStatus
    } = req.body || {};

    const uname = authUser.username;
    const uid = authUser.id;

    let cleanLocation = location !== undefined ? String(location).trim().slice(0, 150) : undefined;
    if (cleanLocation && cleanLocation.toLowerCase().includes('ciudad de méxico') && !location) {
      cleanLocation = '';
    }

    let cleanRelationship = relationship !== undefined ? String(relationship).trim().slice(0, 150) : undefined;
    if (cleanRelationship && (cleanRelationship.toLowerCase().includes('starlight') || cleanRelationship.toLowerCase().includes('cyberpup'))) {
      cleanRelationship = '';
    }

    let cleanSocialLinks;
    if (socialLinks && typeof socialLinks === 'object') {
      cleanSocialLinks = {};
      for (const [k, rawV] of Object.entries(socialLinks)) {
        const v = String(rawV || '').trim().slice(0, 200);
        if (!v || v.includes('mastereng_learner') || v.includes('starlight') || v.includes('cyberpup')) continue;
        cleanSocialLinks[String(k).slice(0, 40)] = v;
      }
    }

    const incomingAvatarUrl = avatarCustomUrl !== undefined ? avatarCustomUrl : avatar;
    if (incomingAvatarUrl && String(incomingAvatarUrl).length > 600000) {
      return res.status(413).json({ error: 'La imagen de avatar supera el tamaño máximo permitido (500 KB).' });
    }
    if (coverPhoto && String(coverPhoto).length > 800000) {
      return res.status(413).json({ error: 'La foto de portada supera el tamaño máximo permitido (700 KB).' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    // Cargar perfil previo para no borrar campos omitidos en actualizaciones parciales (ej. solo avatar)
    const prevRes = await client.query(
      'SELECT * FROM user_social_profiles WHERE user_id = $1 OR LOWER(username) = LOWER($2) LIMIT 1',
      [uid, uname]
    );
    const prev = prevRes.rows[0] || {};

    const finalBio = bio !== undefined ? String(bio).trim().slice(0, 500) : (prev.bio || '');
    const finalLocation = cleanLocation !== undefined ? cleanLocation : (prev.location || '');
    const finalRelationship = cleanRelationship !== undefined ? cleanRelationship : (prev.relationship || '');
    const finalCover = coverPhoto !== undefined ? String(coverPhoto) : (prev.cover_photo || 'linear-gradient(135deg, #0284c7 0%, #6366f1 50%, #a855f7 100%)');
    const finalAvatarCustomUrl = incomingAvatarUrl !== undefined ? String(incomingAvatarUrl) : (prev.avatar_custom_url || '');
    const finalAvatarType = avatarType !== undefined ? String(avatarType).slice(0, 50) : (incomingAvatarUrl ? 'custom' : (prev.avatar_type || 'emoji'));
    const finalAvatarEmoji = avatarEmoji !== undefined ? String(avatarEmoji).slice(0, 30) : (prev.avatar_emoji || '🦊');
    const finalHobbies = Array.isArray(hobbies)
      ? hobbies.map(h => String(h).trim().slice(0, 60)).filter(h => h && !h.includes('CyberPup')).slice(0, 20)
      : (typeof prev.hobbies === 'string' ? JSON.parse(prev.hobbies) : (prev.hobbies || []));
    const finalSocialLinks = cleanSocialLinks !== undefined
      ? cleanSocialLinks
      : (typeof prev.social_links === 'string' ? JSON.parse(prev.social_links) : (prev.social_links || {}));

    await client.query(
      `INSERT INTO user_social_profiles (
        user_id, username, bio, location, relationship, cover_photo,
        avatar_type, avatar_emoji, avatar_custom_url, hobbies, social_links, updated_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11::jsonb, NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        username = EXCLUDED.username,
        bio = EXCLUDED.bio,
        location = EXCLUDED.location,
        relationship = EXCLUDED.relationship,
        cover_photo = EXCLUDED.cover_photo,
        avatar_type = EXCLUDED.avatar_type,
        avatar_emoji = EXCLUDED.avatar_emoji,
        avatar_custom_url = EXCLUDED.avatar_custom_url,
        hobbies = EXCLUDED.hobbies,
        social_links = EXCLUDED.social_links,
        updated_at = NOW()`,
      [
        uid,
        uname,
        finalBio,
        finalLocation,
        finalRelationship,
        finalCover,
        finalAvatarType,
        finalAvatarEmoji,
        finalAvatarCustomUrl,
        JSON.stringify(finalHobbies),
        JSON.stringify(finalSocialLinks)
      ]
    );

    const cleanOnboarding = (onboardingStatus === 'completed' || onboardingStatus === 'never_show_again')
      ? onboardingStatus
      : null;
    if (cleanOnboarding) {
      await client.query(
        'UPDATE users SET onboarding_status = $1, updated_at = NOW() WHERE id = $2',
        [cleanOnboarding, uid]
      );
    }

    const statsRes = await client.query('SELECT exp, rank, level FROM user_stats WHERE user_id = $1', [uid]);
    await client.query('COMMIT');

    const statsRow = statsRes.rows[0] || {};
    const profileData = {
      username: uname,
      bio: finalBio,
      location: finalLocation,
      relationship: finalRelationship,
      coverPhoto: finalCover,
      avatarType: finalAvatarType,
      avatarEmoji: finalAvatarEmoji,
      avatarCustomUrl: finalAvatarCustomUrl,
      hobbies: finalHobbies,
      socialLinks: finalSocialLinks,
      exp: Number(statsRow.exp ?? authUser.exp ?? 0),
      rank: statsRow.rank || authUser.rank || 'Bronce',
      level: Number(statsRow.level || 1),
      updatedAt: new Date().toISOString()
    };

    inMemoryProfiles.set(uname.toLowerCase(), profileData);
    return res.json({
      success: true,
      message: 'Perfil social actualizado exitosamente en PostgreSQL.',
      profile: profileData
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [PROFILE-UPDATE] Error:', err.message);
    return handleDatabaseError(res, err, 'Error al actualizar el perfil social.');
  } finally {
    if (client) client.release();
  }
});

// ========================================================
// 5. GET /api/profile/:username: Recupera perfil limpio con EXP real
// ========================================================
app.get('/api/profile/:username', requireVerifiedAuth, async (req, res) => {
  try {
    const uname = (req.params.username || '').trim();
    if (!uname) return res.status(400).json({ error: 'Username requerido' });

    let client;
    let userExp = 0;
    let userRank = 'Bronce';
    let userLevel = 1;

    try {
      client = await pool.connect();

      // Consultar EXP real del usuario en la base de datos
      try {
        const statsRes = await client.query(`
          SELECT s.exp, s.rank, s.level
          FROM user_stats s
          JOIN users u ON s.user_id = u.id
          WHERE LOWER(u.username) = LOWER($1)
        `, [uname]);
        if (statsRes.rows.length > 0) {
          userExp = Number(statsRes.rows[0].exp) || 0;
          userRank = statsRes.rows[0].rank || 'Bronce';
          userLevel = Number(statsRes.rows[0].level) || 1;
        }
      } catch (_) {}

      let realPetsCount = 0;
      let realCoopCount = 0;
      try {
        const petsCnt = await client.query(
          'SELECT COUNT(*)::int AS cnt FROM user_pets WHERE LOWER(username) = LOWER($1) OR LOWER(co_parent_username) = LOWER($1)',
          [uname]
        );
        realPetsCount = petsCnt.rows[0]?.cnt || 0;
        const coopCnt = await client.query(
          `SELECT COUNT(*)::int AS cnt FROM coop_groups WHERE members @> $1::jsonb`,
          [JSON.stringify([{ username: uname }])]
        );
        realCoopCount = coopCnt.rows[0]?.cnt || 0;
      } catch (_) {}

      const result = await client.query(`
        SELECT username, bio, location, relationship, cover_photo,
               avatar_type, avatar_emoji, avatar_custom_url, hobbies, social_links, updated_at
        FROM user_social_profiles
        WHERE LOWER(username) = LOWER($1)
      `, [uname]);
      client.release();

      if (result.rows.length > 0) {
        const row = result.rows[0];

        // Higienizar cualquier dato demo residual en BD
        let loc = row.location || '';
        if (loc.toLowerCase().includes('ciudad de méxico')) loc = '';

        let rel = row.relationship || '';
        if (rel.toLowerCase().includes('starlight') || rel.toLowerCase().includes('cyberpup')) rel = '';

        let links = typeof row.social_links === 'string' ? JSON.parse(row.social_links) : (row.social_links || {});
        Object.keys(links).forEach(k => {
          if (String(links[k]).includes('mastereng_learner')) delete links[k];
        });

        return res.json({
          success: true,
          profile: {
            username: row.username,
            bio: row.bio || '',
            location: loc,
            relationship: rel,
            coverPhoto: row.cover_photo,
            avatarType: row.avatar_type || 'emoji',
            avatarEmoji: row.avatar_emoji || '🦊',
            avatarCustomUrl: row.avatar_custom_url || '',
            hobbies: typeof row.hobbies === 'string' ? JSON.parse(row.hobbies) : (row.hobbies || []),
            socialLinks: links,
            exp: userExp,
            rank: userRank,
            level: userLevel,
            petsCount: realPetsCount,
            coopCount: realCoopCount,
            updatedAt: row.updated_at
          }
        });
      }
    } catch (dbErr) {
      if (client) client.release();
      console.warn('⚠️ [PROFILE-GET-DB] Fallback a memoria:', dbErr.message);
    }

    const mem = inMemoryProfiles.get(uname.toLowerCase());
    if (mem) {
      return res.json({
        success: true,
        profile: {
          ...mem,
          exp: userExp,
          rank: userRank,
          level: userLevel,
          petsCount: 0,
          coopCount: 0
        }
      });
    }

    // Perfil inicial limpio para usuario nuevo (sin datos hardcodeados ni demos)
    return res.json({
      success: true,
      profile: {
        username: uname,
        bio: '',
        location: '',
        relationship: '',
        coverPhoto: 'linear-gradient(135deg, #0284c7 0%, #6366f1 50%, #a855f7 100%)',
        avatarType: 'emoji',
        avatarEmoji: '🦊',
        avatarCustomUrl: '',
        hobbies: [],
        socialLinks: {},
        exp: userExp,
        rank: userRank,
        level: userLevel,
        petsCount: 0,
        coopCount: 0
      }
    });
  } catch (err) {
    console.error('❌ [PROFILE-GET] Error:', err.message);
    res.status(500).json({ error: 'Error al obtener perfil' });
  }
});

// ========================================================
// 6. ENDPOINTS PERSISTENTES DE GRUPOS CO-OP (/api/pets/coop & /api/coop)
// ========================================================
function formatCoopRow(row) {
  const members = typeof row.members === 'string' ? JSON.parse(row.members) : (row.members || []);
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.type,
    maxMembers: row.max_members,
    ownerUsername: row.owner_username,
    petName: row.pet_name,
    petSpecies: row.pet_species,
    totalExpPool: row.total_exp_pool || 0,
    createdAt: row.created_at,
    members
  };
}

app.get(['/api/pets/coop', '/api/coop'], requireAuth, async (req, res) => {
  try {
    const uname = req.authUser.username.toLowerCase();
    const result = await pool.query('SELECT * FROM coop_groups ORDER BY updated_at DESC LIMIT 100');
    const userGroups = result.rows
      .map(formatCoopRow)
      .filter(g => {
        if (!g.name || g.name.toLowerCase().includes('team english pros')) return false;
        return Array.isArray(g.members) && g.members.some(m => m && String(m.username || '').toLowerCase() === uname);
      });

    return res.json({ success: true, groups: userGroups, count: userGroups.length });
  } catch (err) {
    console.error('❌ [COOP-GET] Error:', err.message);
    return handleDatabaseError(res, err, 'Error al consultar grupos Co-Op.');
  }
});

app.get(['/api/pets/coop/:code', '/api/coop/:code'], requireAuth, async (req, res) => {
  try {
    const code = (req.params.code || '').trim().toUpperCase();
    if (!code) {
      return res.status(400).json({ success: false, error: 'Código requerido' });
    }
    const result = await pool.query('SELECT * FROM coop_groups WHERE code = $1', [code]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, error: 'Grupo Co-Op no encontrado' });
    }
    return res.json({ success: true, group: formatCoopRow(result.rows[0]) });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error al consultar sala Co-Op.');
  }
});

app.post(['/api/pets/coop', '/api/coop'], requireAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    const { name, type, petName, petSpecies, maxMembers } = req.body || {};
    const gName = String(name || '').trim().slice(0, 120);
    if (!gName || gName.toLowerCase() === 'team english pros') {
      return res.status(400).json({ error: 'Nombre de grupo requerido y no puede ser demo' });
    }

    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'COOP-';
    for (let i = 0; i < 4; i++) code += chars.charAt(crypto.randomInt(0, chars.length));

    const groupId = 'coop_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex');
    const groupType = type === 'duo' ? 'duo' : 'squad';
    const maxCap = groupType === 'duo' ? 2 : Math.min(8, Math.max(2, Number(maxMembers) || 4));
    const members = [
      {
        id: 'mem_' + authUser.id,
        userId: authUser.id,
        username: authUser.username,
        avatar: '🦊',
        role: 'Líder de Crianza',
        isOwner: true,
        expContributed: 0,
        streakDays: authUser.streak_days || 1,
        joinedAt: new Date().toISOString()
      }
    ];

    const insertRes = await pool.query(
      `INSERT INTO coop_groups (
        id, code, name, type, max_members, owner_user_id, owner_username,
        pet_name, pet_species, total_exp_pool, members, updated_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 0, $10::jsonb, NOW())
      RETURNING *`,
      [
        groupId,
        code,
        gName,
        groupType,
        maxCap,
        authUser.id,
        authUser.username,
        String(petName || 'Mascota').trim().slice(0, 100),
        String(petSpecies || 'fox').trim().slice(0, 50),
        JSON.stringify(members)
      ]
    );

    const newGroup = formatCoopRow(insertRes.rows[0]);
    inMemoryCoopGroups.set(code, newGroup);
    return res.json({ success: true, message: 'Grupo Co-Op creado con éxito', group: newGroup });
  } catch (err) {
    console.error('❌ [COOP-CREATE] Error:', err.message);
    return handleDatabaseError(res, err, 'Error al crear grupo Co-Op.');
  }
});

app.post(['/api/pets/coop/join', '/api/coop/join'], requireAuth, async (req, res) => {
  let client = null;
  try {
    const authUser = req.authUser;
    const cleanCode = String((req.body && req.body.code) || '').trim().toUpperCase();
    if (!cleanCode) {
      return res.status(400).json({ error: 'Código de sala requerido.' });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    const grpRes = await client.query('SELECT * FROM coop_groups WHERE code = $1 FOR UPDATE', [cleanCode]);
    if (grpRes.rows.length === 0) {
      await safeRollback(client);
      return res.status(404).json({
        success: false,
        error: `No existe ninguna sala Co-Op con el código ${cleanCode}.`
      });
    }

    const row = grpRes.rows[0];
    const members = typeof row.members === 'string' ? JSON.parse(row.members) : (row.members || []);
    const exists = members.some(m => m && m.username && m.username.toLowerCase() === authUser.username.toLowerCase());

    if (!exists) {
      if (members.length >= (row.max_members || 4)) {
        await safeRollback(client);
        return res.status(400).json({ error: 'La sala Co-Op ya alcanzó su límite máximo de miembros' });
      }
      members.push({
        id: 'mem_' + authUser.id,
        userId: authUser.id,
        username: authUser.username,
        avatar: '🎓',
        role: 'Co-Parent',
        isOwner: false,
        expContributed: 0,
        streakDays: authUser.streak_days || 1,
        joinedAt: new Date().toISOString()
      });
      await client.query(
        'UPDATE coop_groups SET members = $1::jsonb, updated_at = NOW() WHERE id = $2',
        [JSON.stringify(members), row.id]
      );
    }

    await client.query('COMMIT');
    const group = formatCoopRow({ ...row, members });
    inMemoryCoopGroups.set(cleanCode, group);

    return res.json({
      success: true,
      message: `¡Te has vinculado exitosamente a la sala compartida ${cleanCode}!`,
      group
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [COOP-JOIN] Error:', err.message);
    return handleDatabaseError(res, err, 'Error al unirse a sala Co-Op.');
  } finally {
    if (client) client.release();
  }
});

// ========================================================
// 7. DIRECTORIO SOCIAL SIN PII, CÓDIGOS DE AMIGO, REPORTES Y SALAS JEST
// ========================================================
app.get('/api/users/directory', requireVerifiedAuth, async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
    const params = [req.authUser.id, limit];
    let filterSql = '';
    if (q) {
      params.push(`%${q}%`);
      filterSql = `AND (LOWER(u.username) LIKE $3 OR LOWER(COALESCE(u.game_id, '')) LIKE $3)`;
    }

    const result = await pool.query(
      `SELECT
        u.id,
        COALESCE(u.game_id, 'MENG-' || LPAD(u.id::text, 4, '0')) AS game_id,
        u.username,
        COALESCE(u.avatar_url, '') AS avatar_url,
        GREATEST(COALESCE(u.exp, 0), COALESCE(s.exp, 0))::int AS exp,
        COALESCE(s.rank, u.rank, 'Bronce') AS rank
      FROM users u
      LEFT JOIN user_stats s ON u.id = s.user_id
      WHERE u.id <> $1
        AND u.role <> 'guest'
        AND LOWER(COALESCE(u.username, '')) <> 'invitado'
        AND NOT EXISTS (
          SELECT 1 FROM user_blocked_users ub
          WHERE (ub.blocker_user_id = $1 AND (ub.blocked_user_id = u.id OR LOWER(ub.blocked_username) = LOWER(u.username)))
             OR (ub.blocked_user_id = $1 AND ub.blocker_user_id = u.id)
        )
        ${filterSql}
      ORDER BY GREATEST(COALESCE(u.exp, 0), COALESCE(s.exp, 0)) DESC, u.id DESC
      LIMIT $2`,
      params
    );

    const users = result.rows.map(u => ({
      ...u,
      gameId: u.game_id,
      friendCode: u.game_id
    }));

    return res.json({ success: true, users });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error consultando directorio de estudiantes.');
  }
});

app.post('/api/users/register-code', requireVerifiedAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    let canonicalCode = authUser.game_id;
    if (!canonicalCode) {
      const client = await pool.connect();
      try {
        canonicalCode = await generateUniqueGameId(client, req.body && (req.body.gameId || req.body.friendCode));
        await client.query('UPDATE users SET game_id = $1, updated_at = NOW() WHERE id = $2', [canonicalCode, authUser.id]);
      } finally {
        client.release();
      }
    }
    return res.json({
      success: true,
      gameId: canonicalCode,
      friendCode: canonicalCode
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error registrando código de jugador.');
  }
});

// ========================================================
// 7.1 MODERACIÓN UGC GOOGLE PLAY: REPORTES Y BLOQUEO DE USUARIOS EN CHATS
// ========================================================
const SOCIAL_REPORT_REASONS = new Set(['spam', 'harassment', 'inappropriate', 'other']);

function normalizeReportReason(rawReason) {
  const clean = String(rawReason || '').trim().toLowerCase();
  if (clean === 'acoso') return 'harassment';
  if (clean === 'contenido inapropiado' || clean === 'inappropriate_content') return 'inappropriate';
  if (clean === 'otro') return 'other';
  return SOCIAL_REPORT_REASONS.has(clean) ? clean : 'other';
}

app.post('/api/social/report', requireVerifiedAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    const body = req.body || {};
    const reportedUsername = String(body.reportedUsername || body.targetUsername || '').trim().slice(0, 100);
    const reportedGameId = String(body.reportedGameId || body.targetGameId || '').trim().slice(0, 32);
    const messageId = String(body.messageId || '').trim().slice(0, 96);
    const messageExcerpt = String(body.messageExcerpt || '').trim().slice(0, 500);
    const details = String(body.details || '').trim().slice(0, 1000);
    const reason = normalizeReportReason(body.reason);

    if (!reportedUsername && !reportedGameId) {
      return res.status(400).json({ success: false, error: 'Se requiere identificar al usuario o mensaje reportado.' });
    }

    let reportedUserId = parseInt(body.reportedUserId || body.targetUserId, 10);
    if (isNaN(reportedUserId)) reportedUserId = null;
    if (!reportedUserId && (reportedUsername || reportedGameId)) {
      const lookup = await pool.query(
        'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR ($2 <> \'\' AND LOWER(game_id) = LOWER($2)) LIMIT 1',
        [reportedUsername, reportedGameId]
      );
      if (lookup.rows.length > 0) reportedUserId = lookup.rows[0].id;
    }

    const reportId = 'srep_' + Date.now() + '_' + crypto.randomBytes(3).toString('hex');
    const result = await pool.query(
      `INSERT INTO social_reports (
         id, reporter_user_id, reporter_username,
         reported_user_id, reported_username, reported_game_id,
         message_id, message_excerpt, reason, details, status, created_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', NOW())
       RETURNING id, reason, reported_username, created_at`,
      [
        reportId,
        authUser.id,
        authUser.username,
        reportedUserId,
        reportedUsername || reportedGameId,
        reportedGameId,
        messageId,
        messageExcerpt,
        reason,
        details
      ]
    );

    return res.status(201).json({
      success: true,
      report: result.rows[0],
      message: 'Reporte registrado. Nuestro equipo de seguridad lo revisará.'
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error guardando reporte de moderación.');
  }
});

app.get('/api/admin/social-reports', adminIpWhitelist, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, reporter_user_id, reporter_username, reported_user_id, reported_username,
              reported_game_id, message_id, message_excerpt, reason, details, status, created_at
       FROM social_reports
       ORDER BY created_at DESC
       LIMIT 200`
    );
    return res.json({ success: true, reports: result.rows });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error consultando reportes sociales.');
  }
});

async function syncBlockedUsersProfileJson(userId, username) {
  const listRes = await pool.query(
    'SELECT blocked_username, blocked_game_id, created_at FROM user_blocked_users WHERE blocker_user_id = $1 ORDER BY created_at DESC',
    [userId]
  );
  const blockedArr = listRes.rows;
  await pool.query(
    `INSERT INTO user_social_profiles (user_id, username, blocked_users, updated_at)
     VALUES ($1, $2, $3::jsonb, NOW())
     ON CONFLICT (user_id) DO UPDATE SET blocked_users = EXCLUDED.blocked_users, updated_at = NOW()`,
    [userId, username, JSON.stringify(blockedArr)]
  );
  return blockedArr;
}

app.get('/api/social/blocked', requireVerifiedAuth, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, blocked_user_id, blocked_username, blocked_game_id, created_at
       FROM user_blocked_users
       WHERE blocker_user_id = $1
       ORDER BY created_at DESC`,
      [req.authUser.id]
    );
    return res.json({ success: true, blocked: result.rows });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error obteniendo lista de usuarios bloqueados.');
  }
});

app.post('/api/social/block', requireVerifiedAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    const body = req.body || {};
    const targetUsername = String(body.targetUsername || body.blockedUsername || body.username || '').trim().slice(0, 100);
    const targetGameId = String(body.targetGameId || body.blockedGameId || body.friendCode || '').trim().slice(0, 32);

    if (!targetUsername && !targetGameId) {
      return res.status(400).json({ success: false, error: 'Se requiere especificar el usuario a bloquear.' });
    }
    if (targetUsername.toLowerCase() === String(authUser.username || '').toLowerCase()) {
      return res.status(400).json({ success: false, error: 'No puedes bloquearte a ti mismo.' });
    }

    let targetUserId = parseInt(body.targetUserId || body.blockedUserId, 10);
    if (isNaN(targetUserId)) targetUserId = null;
    if (!targetUserId) {
      const lookup = await pool.query(
        'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR ($2 <> \'\' AND LOWER(game_id) = LOWER($2)) LIMIT 1',
        [targetUsername, targetGameId]
      );
      if (lookup.rows.length > 0) targetUserId = lookup.rows[0].id;
    }

    await pool.query(
      `INSERT INTO user_blocked_users (blocker_user_id, blocked_user_id, blocked_username, blocked_game_id, created_at)
       VALUES ($1, $2, $3, $4, NOW())
       ON CONFLICT (blocker_user_id, blocked_username) DO UPDATE
       SET blocked_game_id = COALESCE(NULLIF(EXCLUDED.blocked_game_id, ''), user_blocked_users.blocked_game_id)`,
      [authUser.id, targetUserId, targetUsername || targetGameId, targetGameId]
    );

    const blocked = await syncBlockedUsersProfileJson(authUser.id, authUser.username);
    return res.status(200).json({ success: true, blocked, message: 'Usuario bloqueado correctamente.' });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error bloqueando usuario.');
  }
});

app.delete('/api/social/block/:target', requireVerifiedAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    const target = decodeURIComponent(String(req.params.target || '')).trim();
    if (!target) {
      return res.status(400).json({ success: false, error: 'Usuario inválido para desbloquear.' });
    }

    await pool.query(
      `DELETE FROM user_blocked_users
       WHERE blocker_user_id = $1
         AND (LOWER(blocked_username) = LOWER($2) OR LOWER(blocked_game_id) = LOWER($2))`,
      [authUser.id, target]
    );

    const blocked = await syncBlockedUsersProfileJson(authUser.id, authUser.username);
    return res.status(200).json({ success: true, blocked, message: 'Usuario desbloqueado correctamente.' });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error desbloqueando usuario.');
  }
});

// ========================================================
// ENLACE COMPARTIBLE DE AMISTAD (HABILITAR / DESHABILITAR / ROTAR / AGREGAR)
// ========================================================
async function ensureUserInviteTokenRow(userId) {
  const existing = await pool.query(
    'SELECT id, username, game_id, rank, invite_token, COALESCE(invite_link_enabled, TRUE) AS invite_link_enabled FROM users WHERE id = $1 LIMIT 1',
    [userId]
  );
  if (existing.rows.length === 0) return null;
  let row = existing.rows[0];
  if (!row.invite_token) {
    const newToken = crypto.randomBytes(10).toString('hex');
    const updated = await pool.query(
      'UPDATE users SET invite_token = $1, invite_link_enabled = COALESCE(invite_link_enabled, TRUE), updated_at = NOW() WHERE id = $2 RETURNING id, username, game_id, rank, invite_token, COALESCE(invite_link_enabled, TRUE) AS invite_link_enabled',
      [newToken, userId]
    );
    row = updated.rows[0] || row;
  }
  return row;
}

function buildPublicFriendInviteUrl(req, token) {
  const configuredOrigin = String(process.env.PUBLIC_APP_URL || '').trim().replace(/\/+$/, '');
  const baseOrigin = configuredOrigin || 'https://english-app-frontend-3j9w.onrender.com';
  return `${baseOrigin}/?addFriend=${encodeURIComponent(token)}`;
}

app.get('/api/social/invite-link', requireVerifiedAuth, async (req, res) => {
  try {
    const row = await ensureUserInviteTokenRow(req.authUser.id);
    if (!row) {
      return res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
    }
    return res.json({
      success: true,
      enabled: Boolean(row.invite_link_enabled),
      token: row.invite_token,
      inviteUrl: buildPublicFriendInviteUrl(req, row.invite_token),
      username: row.username,
      gameId: row.game_id
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error obteniendo tu enlace de amistad.');
  }
});

app.post('/api/social/invite-link/toggle', requireVerifiedAuth, async (req, res) => {
  try {
    const body = req.body || {};
    const regenerate = Boolean(body.regenerate);
    const hasEnabledFlag = typeof body.enabled === 'boolean';
    const current = await ensureUserInviteTokenRow(req.authUser.id);
    if (!current) {
      return res.status(404).json({ success: false, error: 'Usuario no encontrado.' });
    }

    const nextEnabled = hasEnabledFlag ? body.enabled : Boolean(current.invite_link_enabled);
    const nextToken = regenerate ? crypto.randomBytes(10).toString('hex') : current.invite_token;

    const updated = await pool.query(
      'UPDATE users SET invite_link_enabled = $1, invite_token = $2, updated_at = NOW() WHERE id = $3 RETURNING id, username, game_id, invite_token, invite_link_enabled',
      [nextEnabled, nextToken, req.authUser.id]
    );
    const row = updated.rows[0];
    return res.json({
      success: true,
      enabled: Boolean(row.invite_link_enabled),
      token: row.invite_token,
      inviteUrl: buildPublicFriendInviteUrl(req, row.invite_token),
      message: regenerate
        ? 'Se generó un nuevo enlace privado. El enlace anterior dejó de funcionar.'
        : (row.invite_link_enabled ? 'Tu enlace de amistad está habilitado.' : 'Tu enlace de amistad fue deshabilitado.')
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error actualizando la configuración de tu enlace.');
  }
});

app.get('/api/social/invite-link/resolve/:token', async (req, res) => {
  try {
    const token = String(req.params.token || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(token)) {
      return res.status(400).json({ success: false, error: 'Enlace de invitación inválido.' });
    }
    const result = await pool.query(
      'SELECT id, username, game_id, rank, COALESCE(invite_link_enabled, TRUE) AS invite_link_enabled FROM users WHERE invite_token = $1 LIMIT 1',
      [token]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, code: 'INVITE_NOT_FOUND', error: 'Este enlace de amistad no existe o fue renovado.' });
    }
    const host = result.rows[0];
    if (!host.invite_link_enabled) {
      return res.status(403).json({
        success: false,
        code: 'INVITE_DISABLED',
        error: 'Este usuario deshabilitó su enlace de invitación para proteger su privacidad.'
      });
    }
    return res.json({
      success: true,
      user: {
        username: host.username,
        gameId: host.game_id,
        rank: host.rank || 'Bronce'
      }
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error validando el enlace de amistad.');
  }
});

app.post('/api/social/invite-link/accept', requireVerifiedAuth, async (req, res) => {
  try {
    const authUser = req.authUser;
    const token = String((req.body && req.body.token) || '').trim();
    if (!/^[a-zA-Z0-9_-]{8,64}$/.test(token)) {
      return res.status(400).json({ success: false, error: 'Token de invitación inválido.' });
    }

    const result = await pool.query(
      'SELECT id, username, game_id, rank, COALESCE(invite_link_enabled, TRUE) AS invite_link_enabled FROM users WHERE invite_token = $1 LIMIT 1',
      [token]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, code: 'INVITE_NOT_FOUND', error: 'Este enlace de amistad no existe o ya fue reemplazado.' });
    }
    const host = result.rows[0];
    if (!host.invite_link_enabled) {
      return res.status(403).json({
        success: false,
        code: 'INVITE_DISABLED',
        error: 'Este enlace de amistad está deshabilitado por su propietario.'
      });
    }
    if (Number(host.id) === Number(authUser.id)) {
      return res.status(400).json({ success: false, code: 'SELF_INVITE', error: 'Este es tu propio enlace de amistad.' });
    }

    // Verificar si alguno de los dos usuarios bloqueó al otro
    const blockCheck = await pool.query(
      `SELECT 1 FROM user_blocked_users
       WHERE (blocker_user_id = $1 AND (blocked_user_id = $2 OR LOWER(blocked_username) = LOWER($3)))
          OR (blocker_user_id = $2 AND (blocked_user_id = $1 OR LOWER(blocked_username) = LOWER($4)))
       LIMIT 1`,
      [host.id, authUser.id, authUser.username, host.username]
    );
    if (blockCheck.rows.length > 0) {
      return res.status(403).json({ success: false, error: 'No es posible agregar a este usuario en este momento.' });
    }

    // Registrar amistad bidireccional en PostgreSQL
    await pool.query(
      `INSERT INTO user_friends (user_id, friend_user_id)
       VALUES ($1, $2), ($2, $1)
       ON CONFLICT (user_id, friend_user_id) DO NOTHING`,
      [authUser.id, host.id]
    );

    return res.json({
      success: true,
      message: `¡Ahora eres amigo de ${host.username}!`,
      friend: {
        username: host.username,
        gameId: host.game_id,
        rank: host.rank || 'Bronce'
      }
    });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error al aceptar la invitación de amistad.');
  }
});

app.post('/api/reports', async (req, res) => {
  try {
    const authUser = await resolveAuthenticatedUser(req);
    const body = req.body || {};
    const description = String(body.description || '').trim().slice(0, 1000);
    if (!description) {
      return res.status(400).json({ success: false, error: 'La descripción del reporte es obligatoria.' });
    }
    const email = (authUser ? authUser.email : String(body.email || 'anonimo@mastereng.local')).trim().toLowerCase().slice(0, 255);
    const moduleName = String(body.module || 'General').trim().slice(0, 100);
    const userAgent = String(body.userAgent || '').slice(0, 250);
    const reportId = String(body.id || ('rep_' + Date.now() + '_' + crypto.randomBytes(2).toString('hex'))).slice(0, 64);

    const countRes = await pool.query(
      `SELECT COUNT(*)::int AS cnt FROM bug_reports WHERE email = $1 AND created_at >= CURRENT_DATE`,
      [email]
    );
    if ((countRes.rows[0]?.cnt || 0) >= 5) {
      return res.status(429).json({ success: false, error: 'Límite diario de 5 reportes alcanzado.' });
    }

    await pool.query(
      `INSERT INTO bug_reports (id, user_id, email, module, description, user_agent)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO NOTHING`,
      [reportId, authUser ? authUser.id : null, email, moduleName, description, userAgent]
    );

    return res.status(201).json({ success: true, id: reportId });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error guardando reporte de fallo.');
  }
});

app.get('/api/reports', adminIpWhitelist, requireAdmin, async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, email, module, description, user_agent AS "userAgent", created_at AS date
       FROM bug_reports
       ORDER BY created_at DESC
       LIMIT 100`
    );
    return res.json(result.rows);
  } catch (err) {
    return handleDatabaseError(res, err, 'Error consultando reportes de fallos.');
  }
});

app.post('/api/jest/room', requireAuth, async (req, res) => {
  try {
    const { roomCode, topic, friendId, friendName, state } = req.body || {};
    const cleanCode = String(roomCode || '').trim().toUpperCase().slice(0, 32);
    if (!cleanCode) {
      return res.status(400).json({ success: false, error: 'roomCode es obligatorio.' });
    }
    const result = await pool.query(
      `INSERT INTO jest_rooms (room_code, host_user_id, topic, friend_id, friend_name, state, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, NOW())
       ON CONFLICT (room_code) DO UPDATE SET
         topic = COALESCE(EXCLUDED.topic, jest_rooms.topic),
         friend_id = COALESCE(EXCLUDED.friend_id, jest_rooms.friend_id),
         friend_name = COALESCE(EXCLUDED.friend_name, jest_rooms.friend_name),
         state = jest_rooms.state || EXCLUDED.state,
         updated_at = NOW()
       RETURNING room_code, topic, friend_id, friend_name, state, updated_at`,
      [
        cleanCode,
        req.authUser.id,
        topic ? String(topic).slice(0, 100) : null,
        friendId ? String(friendId).slice(0, 64) : null,
        friendName ? String(friendName).slice(0, 100) : null,
        JSON.stringify(state && typeof state === 'object' ? state : {})
      ]
    );
    return res.json({ success: true, room: result.rows[0] });
  } catch (err) {
    return handleDatabaseError(res, err, 'Error sincronizando sala Jest.');
  }
});

// MÓDULO DE ADMINISTRACIÓN (/api/admin)
// ========================================================
app.use('/api/admin', adminIpWhitelist);

// 1. GET /api/admin/users: Lista todos los usuarios con estadísticas consolidadas
app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    const query = `
      SELECT 
        u.id,
        COALESCE(u.game_id, 'MENG-' || LPAD(u.id::text, 4, '0')) AS game_id,
        u.username,
        u.email,
        u.role,
        COALESCE(NULLIF(s.rank, ''), u.rank, 'Bronce') AS rank,
        GREATEST(COALESCE(u.exp, 0), COALESCE(s.exp, 0))::int AS exp,
        GREATEST(COALESCE(u.streak_days, 1), COALESCE(s.streak_days, 1))::int AS streak_days,
        u.created_at
      FROM users u
      LEFT JOIN user_stats s ON u.id = s.user_id
      ORDER BY u.id DESC;
    `;
    const result = await pool.query(query);

    const users = result.rows.map(user => ({
      ...user,
      gameId: user.game_id
    }));

    if (req.query.format === 'object' || req.query.wrap === 'true') {
      return res.status(200).json({
        success: true,
        users,
        total: users.length
      });
    }

    return res.status(200).json(users);
  } catch (err) {
    console.error('❌ [ADMIN-USERS] Error obteniendo usuarios:', err.message);
    return handleDatabaseError(res, err, 'Error al obtener la lista de usuarios.');
  }
});

// Alias adicional para listar usuarios
app.get('/api/users', requireAdmin, async (req, res) => {
  try {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    const query = `
      SELECT 
        u.id,
        COALESCE(u.game_id, 'MENG-' || LPAD(u.id::text, 4, '0')) AS game_id,
        u.username,
        u.email,
        u.role,
        COALESCE(NULLIF(s.rank, ''), u.rank, 'Bronce') AS rank,
        GREATEST(COALESCE(u.exp, 0), COALESCE(s.exp, 0))::int AS exp,
        GREATEST(COALESCE(u.streak_days, 1), COALESCE(s.streak_days, 1))::int AS streak_days,
        u.created_at
      FROM users u
      LEFT JOIN user_stats s ON u.id = s.user_id
      ORDER BY u.id DESC;
    `;
    const result = await pool.query(query);
    const users = result.rows.map(user => ({ ...user, gameId: user.game_id }));
    return res.status(200).json(users);
  } catch (err) {
    return handleDatabaseError(res, err, 'Error al obtener la lista de usuarios.');
  }
});

async function verifyStoredPassword(userRow, rawPass) {
  if (!userRow || !rawPass) return false;
  const storedHash = userRow.password_hash || userRow.password;
  if (!storedHash || storedHash === 'google-oauth') return false;
  if (typeof storedHash === 'string' && storedHash.startsWith('$2')) {
    return bcrypt.compare(String(rawPass), storedHash);
  }
  return String(rawPass) === String(storedHash);
}

async function deleteUserCascadeById(client, targetUser) {
  const targetId = targetUser.id;
  const usernameLower = (targetUser.username || '').toLowerCase();
  const emailLower = (targetUser.email || '').toLowerCase();

  await client.query('DELETE FROM processed_sync_events WHERE user_id = $1', [targetId]);
  await client.query('DELETE FROM user_pets WHERE user_id = $1 OR LOWER(username) = LOWER($2)', [targetId, targetUser.username]);
  await client.query('DELETE FROM user_social_profiles WHERE user_id = $1 OR LOWER(username) = LOWER($2)', [targetId, targetUser.username]);
  await client.query('DELETE FROM coop_groups WHERE owner_user_id = $1', [targetId]);
  await client.query('DELETE FROM toefl_history WHERE user_id = $1', [targetId]);
  await client.query('DELETE FROM module_progress WHERE user_id = $1', [targetId]);
  await client.query('DELETE FROM user_stats WHERE user_id = $1', [targetId]);
  await client.query('DELETE FROM users WHERE id = $1', [targetId]);

  if (usernameLower) {
    inMemoryPets.delete(usernameLower);
    inMemoryProfiles.delete(usernameLower);
  }
  if (emailLower) {
    inMemoryPets.delete(emailLower);
    inMemoryProfiles.delete(emailLower);
  }
}

// 2. DELETE /api/admin/users/:id: Eliminación en cascada con protecciones estrictas
app.delete('/api/admin/users/:id', requireAdmin, async (req, res) => {
  let client = null;
  try {
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({ success: false, error: 'ID de usuario inválido.' });
    }

    // Protección contra auto-eliminación
    if (req.adminUser && req.adminUser.id === targetId) {
      return res.status(400).json({
        success: false,
        error: 'Acción no permitida: no puedes auto-eliminar tu propia cuenta de administrador.'
      });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    // Verificar existencia del usuario
    const checkUser = await client.query(
      'SELECT id, username, email, role FROM users WHERE id = $1',
      [targetId]
    );

    if (checkUser.rows.length === 0) {
      await safeRollback(client);
      return res.status(404).json({
        success: false,
        error: 'Usuario no encontrado.'
      });
    }

    const targetUser = checkUser.rows[0];

    // Protección contra eliminación del admin principal
    if (
      targetUser.username.toLowerCase() === 'admin' ||
      (targetUser.email && targetUser.email.toLowerCase() === 'admin@antigravity.com')
    ) {
      await safeRollback(client);
      return res.status(403).json({
        success: false,
        error: 'Acción protegida: no se puede eliminar al administrador principal del sistema.'
      });
    }

    // Eliminación completa en cascada (incluyendo mascotas, perfiles, grupos y sesiones)
    await deleteUserCascadeById(client, targetUser);

    await client.query('COMMIT');

    broadcastWebSocketMessage({
      type: 'user_deleted',
      userId: targetId,
      username: targetUser.username,
      timestamp: new Date().toISOString()
    });

    return res.status(200).json({
      success: true,
      message: `Usuario '${targetUser.username}' (ID: ${targetId}) eliminado en cascada exitosamente.`,
      deletedUser: {
        id: targetUser.id,
        username: targetUser.username,
        email: targetUser.email
      }
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [ADMIN-DELETE] Error eliminando usuario:', err.message);
    return handleDatabaseError(res, err, 'Error al eliminar el usuario.');
  } finally {
    if (client) client.release();
  }
});

// 2b. DELETE /api/account/me & POST /api/account/delete (Auto-eliminación Google Play Compliance)
const handleSelfAccountDeletion = async (req, res) => {
  let client = null;
  try {
    const { confirmationText, password } = req.body || {};
    if (String(confirmationText || '').trim().toUpperCase() !== 'ELIMINAR') {
      return res.status(400).json({
        success: false,
        error: 'Debes escribir "ELIMINAR" para confirmar la eliminación definitiva de tu cuenta.'
      });
    }

    client = await pool.connect();
    await client.query('BEGIN');

    const userRes = await client.query(
      'SELECT id, username, email, role, provider, password, password_hash FROM users WHERE id = $1',
      [req.authUser.id]
    );
    if (userRes.rows.length === 0) {
      await safeRollback(client);
      return res.status(404).json({ success: false, error: 'Cuenta no encontrada.' });
    }

    const targetUser = userRes.rows[0];
    if (
      targetUser.username.toLowerCase() === 'admin' ||
      (targetUser.email && targetUser.email.toLowerCase() === 'admin@antigravity.com')
    ) {
      await safeRollback(client);
      return res.status(403).json({
        success: false,
        error: 'La cuenta de administrador principal está protegida contra auto-eliminación.'
      });
    }

    const storedHash = targetUser.password_hash || targetUser.password;
    const isPasswordAccount = targetUser.provider !== 'google' && storedHash && storedHash !== 'google-oauth';
    if (isPasswordAccount) {
      const ok = await verifyStoredPassword(targetUser, password);
      if (!ok) {
        await safeRollback(client);
        return res.status(401).json({
          success: false,
          error: 'Contraseña actual incorrecta. Por seguridad, verifica tu contraseña.'
        });
      }
    }

    await deleteUserCascadeById(client, targetUser);
    await client.query('COMMIT');

    broadcastWebSocketMessage({
      type: 'user_deleted',
      userId: targetUser.id,
      username: targetUser.username,
      timestamp: new Date().toISOString()
    });

    return res.status(200).json({
      success: true,
      message: 'Tu cuenta y todos tus datos han sido eliminados permanentemente.'
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [SELF-DELETE] Error eliminando cuenta:', err.message);
    return handleDatabaseError(res, err, 'Error al eliminar tu cuenta y datos.');
  } finally {
    if (client) client.release();
  }
};
app.delete('/api/account/me', requireAuth, handleSelfAccountDeletion);
app.post('/api/account/delete', requireAuth, handleSelfAccountDeletion);

// 2c. POST /api/account/public-delete-request (Formulario público /delete-account sin sesión)
app.post('/api/account/public-delete-request', async (req, res) => {
  let client = null;
  try {
    const { identifier, email, password, confirmationText, reason } = req.body || {};
    const targetIdent = String(email || identifier || '').trim();
    if (!targetIdent) {
      return res.status(400).json({
        success: false,
        error: 'Ingresa el correo electrónico o nombre de usuario asociado a tu cuenta.'
      });
    }
    if (String(confirmationText || '').trim().toUpperCase() !== 'ELIMINAR') {
      return res.status(400).json({
        success: false,
        error: 'Debes escribir exactamente ELIMINAR para confirmar la solicitud.'
      });
    }

    if (password && String(password).trim().length > 0) {
      client = await pool.connect();
      await client.query('BEGIN');
      const userRes = await client.query(
        'SELECT id, username, email, role, provider, password, password_hash FROM users WHERE LOWER(username) = LOWER($1) OR (email IS NOT NULL AND LOWER(email) = LOWER($1))',
        [targetIdent]
      );
      if (userRes.rows.length === 0) {
        await safeRollback(client);
        return res.status(401).json({
          success: false,
          error: 'No encontramos una cuenta con ese usuario/correo y contraseña.'
        });
      }
      const targetUser = userRes.rows[0];
      if (
        targetUser.username.toLowerCase() === 'admin' ||
        (targetUser.email && targetUser.email.toLowerCase() === 'admin@antigravity.com')
      ) {
        await safeRollback(client);
        return res.status(403).json({
          success: false,
          error: 'Cuenta protegida.'
        });
      }
      const passOk = await verifyStoredPassword(targetUser, password);
      if (!passOk) {
        await safeRollback(client);
        return res.status(401).json({
          success: false,
          error: 'La contraseña proporcionada no coincide con la cuenta.'
        });
      }
      await deleteUserCascadeById(client, targetUser);
      await client.query('COMMIT');
      broadcastWebSocketMessage({
        type: 'user_deleted',
        userId: targetUser.id,
        username: targetUser.username,
        timestamp: new Date().toISOString()
      });
      return res.status(200).json({
        success: true,
        deletedImmediately: true,
        message: 'Identidad verificada. Tu cuenta y todos tus datos asociados fueron eliminados definitivamente.'
      });
    }

    const reqId = 'DEL-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    console.log(`🗑️ [PUBLIC-DELETE-REQUEST] Folio ${reqId} para identificador=${targetIdent} motivo=${String(reason || 'no especificado').slice(0, 120)}`);
    return res.status(200).json({
      success: true,
      deletedImmediately: false,
      requestId: reqId,
      message: `Solicitud registrada con folio ${reqId}. Si iniciaste sesión con Google, también puedes borrar tu cuenta al instante entrando a la app -> Perfil o Ajustes -> "Eliminar mi cuenta y todos mis datos".`
    });
  } catch (err) {
    await safeRollback(client);
    console.error('❌ [PUBLIC-DELETE] Error procesando solicitud pública:', err.message);
    return handleDatabaseError(res, err, 'Error al procesar la solicitud de eliminación.');
  } finally {
    if (client) client.release();
  }
});

// 3. PATCH /api/admin/users/:id/role: Ascenso o degradación de roles ('admin' / 'user')
app.patch('/api/admin/users/:id/role', requireAdmin, async (req, res) => {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({ success: false, error: 'ID de usuario inválido.' });
    }

    const { role } = req.body || {};
    const cleanRole = String(role || '').trim().toLowerCase();

    if (cleanRole !== 'admin' && cleanRole !== 'user' && cleanRole !== 'reviewer') {
      return res.status(400).json({
        success: false,
        error: 'Rol inválido. Los roles permitidos son: admin, user, reviewer.'
      });
    }

    // Verificar si el usuario existe
    const checkUser = await pool.query(
      'SELECT id, username, email, role FROM users WHERE id = $1',
      [targetId]
    );

    if (checkUser.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Usuario no encontrado.'
      });
    }

    const targetUser = checkUser.rows[0];

    // Protección: no degradar al administrador principal
    if (
      cleanRole !== 'admin' &&
      (targetUser.username.toLowerCase() === 'admin' ||
       (targetUser.email && targetUser.email.toLowerCase() === 'admin@antigravity.com'))
    ) {
      return res.status(403).json({
        success: false,
        error: 'Acción protegida: no se puede degradar al administrador principal del sistema.'
      });
    }

    const updateRes = await pool.query(
      `UPDATE users
       SET role = $1
       WHERE id = $2
       RETURNING id, username, email, role, created_at`,
      [cleanRole, targetId]
    );

    const updatedUser = updateRes.rows[0];

    broadcastWebSocketMessage({
      type: 'user_role_updated',
      userId: updatedUser.id,
      username: updatedUser.username,
      newRole: updatedUser.role,
      timestamp: new Date().toISOString()
    });

    return res.status(200).json({
      success: true,
      message: `Rol del usuario '${updatedUser.username}' actualizado a '${updatedUser.role}' exitosamente.`,
      user: updatedUser
    });
  } catch (err) {
    console.error('❌ [ADMIN-ROLE] Error actualizando rol:', err.message);
    return handleDatabaseError(res, err, 'Error al actualizar el rol del usuario.');
  }
});

// 4. GET /api/admin/stats: Métricas globales del sistema
app.get('/api/admin/stats', requireAdmin, async (req, res) => {
  try {
    const statsQuery = `
      SELECT
        (SELECT COUNT(*)::int FROM users) AS total_users,
        (SELECT COUNT(DISTINCT user_id)::int FROM user_stats WHERE last_login >= CURRENT_DATE) AS active_today,
        (SELECT COALESCE(ROUND(AVG(exp)::numeric, 1), 0)::float FROM user_stats) AS avg_exp
    `;
    const result = await pool.query(statsQuery);
    const row = result.rows[0] || { total_users: 0, active_today: 0, avg_exp: 0 };

    return res.status(200).json({
      success: true,
      totalUsers: row.total_users,
      activeUsersToday: row.active_today,
      averageExp: row.avg_exp,
      // Compatibilidad con formato snake_case
      total_users: row.total_users,
      active_today: row.active_today,
      avg_exp: row.avg_exp
    });
  } catch (err) {
    console.error('❌ [ADMIN-STATS] Error consultando métricas globales:', err.message);
    return handleDatabaseError(res, err, 'Error al consultar estadísticas de administración.');
  }
});

// Middleware 404 JSON para rutas /api/* no existentes
app.use('/api', (req, res) => {
  return res.status(404).json({
    success: false,
    error: `Endpoint no encontrado: ${req.method} ${req.originalUrl}`
  });
});

// Middleware global de manejo de errores Express (JSON malformado, errores inesperados)
app.use((err, req, res, next) => {
  console.error('❌ [EXPRESS-ERROR] Error capturado por middleware global:', err.message);
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      error: 'El cuerpo de la petición contiene JSON inválido.',
      details: err.message
    });
  }
  return res.status(err.status || 500).json({
    success: false,
    error: 'Error interno del servidor.',
    details: err.message
  });
});

// ========================================================
// SERVIDOR HTTP & WEBSOCKETS EN TIEMPO REAL
// ========================================================
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

function broadcastWebSocketMessage(data, senderWs = null) {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client !== senderWs && client.readyState === WebSocket.OPEN) {
      try {
        client.send(payload);
      } catch (e) {
        console.error('Error enviando a cliente WebSocket:', e.message);
      }
    }
  });
}

function broadcastAdminWebSocketMessage(data) {
  const payload = typeof data === 'string' ? data : JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN && client.authUser && client.authUser.role === 'admin') {
      try {
        client.send(payload);
      } catch (_) {}
    }
  });
}

wss.on('connection', async (ws, req) => {
  const clientIp = req.socket.remoteAddress;
  ws.authUser = null;

  try {
    const reqUrl = new URL(req.url || '/', 'http://localhost');
    const urlToken = reqUrl.searchParams.get('token');
    if (urlToken) {
      const decoded = verifyToken(urlToken);
      if (decoded && decoded.id) {
        const uRes = await pool.query('SELECT id, game_id, username, role, email_verified FROM users WHERE id = $1', [decoded.id]);
        if (uRes.rows.length > 0) ws.authUser = uRes.rows[0];
      }
    }
  } catch (_) {}

  console.log(`🔌 [WS] Nueva conexión WebSocket desde ${clientIp} (auth: ${ws.authUser ? ws.authUser.username : 'anon'}). Total clientes: ${wss.clients.size}`);

  try {
    ws.send(
      JSON.stringify({
        type: 'connected',
        authenticated: Boolean(ws.authUser),
        verified: Boolean(ws.authUser && ws.authUser.role !== 'guest'),
        game_id: ws.authUser ? ws.authUser.game_id : null,
        message: 'Conectado al servidor WebSocket en tiempo real de EnglishMexa-TutorIA.',
        serverTime: new Date().toISOString()
      })
    );
  } catch (_) {}

  ws.on('message', async (rawMessage) => {
    try {
      const data = JSON.parse(rawMessage.toString());

      switch (data.type) {
        case 'ping':
          ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
          break;

        case 'auth': {
          const decoded = verifyToken(data.token);
          if (decoded && decoded.id) {
            const uRes = await pool.query('SELECT id, game_id, username, role, email_verified FROM users WHERE id = $1', [decoded.id]);
            if (uRes.rows.length > 0) {
              ws.authUser = uRes.rows[0];
              ws.send(JSON.stringify({
                type: 'auth_ok',
                username: ws.authUser.username,
                game_id: ws.authUser.game_id,
                verified: Boolean(ws.authUser.role !== 'guest')
              }));
              break;
            }
          }
          ws.send(JSON.stringify({ type: 'auth_error', error: 'Token inválido o expirado' }));
          break;
        }

        case 'level_up': {
          if (!ws.authUser) {
            ws.send(JSON.stringify({ type: 'error', error: 'Se requiere sesión autenticada para mutar progreso.' }));
            break;
          }
          const uId = ws.authUser.id;
          const module_id = data.module_id ? String(data.module_id).trim().slice(0, 100) : null;
          const new_level = Math.min(100, Math.max(1, parseInt(data.new_level, 10) || 1));
          const safeDelta = Math.min(5000, Math.max(0, parseInt(data.exp_gained, 10) || 0));

          try {
            if (safeDelta > 0) {
              const upRes = await pool.query(
                `UPDATE user_stats
                 SET exp = exp + $1,
                     level = GREATEST(COALESCE(level, 1), FLOOR((exp + $1) / 250.0)::int + 1),
                     last_login = NOW()
                 WHERE user_id = $2
                 RETURNING exp`,
                [safeDelta, uId]
              );
              const totalExp = upRes.rows[0]?.exp || 0;
              const newRank = calculateRank(totalExp);
              await pool.query('UPDATE user_stats SET rank = $1 WHERE user_id = $2', [newRank, uId]);
              await pool.query('UPDATE users SET exp = $1, rank = $2, updated_at = NOW() WHERE id = $3', [totalExp, newRank, uId]);
            }
            if (module_id && data.new_level) {
              await pool.query(
                `INSERT INTO module_progress (user_id, module_id, current_level, updated_at)
                 VALUES ($1, $2, $3, NOW())
                 ON CONFLICT (user_id, module_id) DO UPDATE
                 SET current_level = GREATEST(module_progress.current_level, EXCLUDED.current_level),
                     updated_at = NOW()`,
                [uId, module_id, new_level]
              );
            }
          } catch (dbErr) {
            console.error('❌ [WS:level_up] Error actualizando BD:', dbErr.message);
          }

          broadcastWebSocketMessage({
            type: 'user_level_up',
            username: ws.authUser.username,
            module_id,
            new_level,
            exp_gained: safeDelta,
            timestamp: new Date().toISOString()
          });
          break;
        }

        case 'exp_gained': {
          if (!ws.authUser) {
            ws.send(JSON.stringify({ type: 'error', error: 'Se requiere sesión autenticada para mutar progreso.' }));
            break;
          }
          const uId = ws.authUser.id;
          const safeDelta = Math.min(5000, Math.max(0, parseInt(data.exp_gained, 10) || 0));
          const rawTotal = data.total_exp !== undefined ? parseInt(data.total_exp, 10) : null;
          const safeTotal = rawTotal !== null && !isNaN(rawTotal) ? Math.min(10000000, Math.max(0, rawTotal)) : null;

          let finalTotalExp = null;
          try {
            if (safeTotal !== null) {
              const upRes = await pool.query(
                `UPDATE user_stats
                 SET exp = GREATEST(exp, $1),
                     level = GREATEST(COALESCE(level, 1), FLOOR(GREATEST(exp, $1) / 250.0)::int + 1),
                     last_login = NOW()
                 WHERE user_id = $2
                 RETURNING exp`,
                [safeTotal, uId]
              );
              finalTotalExp = upRes.rows[0]?.exp ?? safeTotal;
            } else if (safeDelta > 0) {
              const upRes = await pool.query(
                `UPDATE user_stats
                 SET exp = exp + $1,
                     level = GREATEST(COALESCE(level, 1), FLOOR((exp + $1) / 250.0)::int + 1),
                     last_login = NOW()
                 WHERE user_id = $2
                 RETURNING exp`,
                [safeDelta, uId]
              );
              finalTotalExp = upRes.rows[0]?.exp ?? 0;
            }
            if (finalTotalExp !== null) {
              const computedRank = calculateRank(finalTotalExp);
              await pool.query('UPDATE user_stats SET rank = $1 WHERE user_id = $2', [computedRank, uId]);
              await pool.query('UPDATE users SET exp = $1, rank = $2, updated_at = NOW() WHERE id = $3', [finalTotalExp, computedRank, uId]);
            }
          } catch (dbErr) {
            console.error('❌ [WS:exp_gained] Error actualizando BD:', dbErr.message);
          }

          broadcastWebSocketMessage({
            type: 'user_exp_updated',
            username: ws.authUser.username,
            exp_gained: safeDelta,
            total_exp: finalTotalExp,
            reason: data.reason || 'gameplay',
            timestamp: new Date().toISOString()
          });
          break;
        }

        default:
          console.log(`ℹ️ [WS] Tipo no manejado: ${data.type}`);
          break;
      }
    } catch (e) {
      console.error('❌ [WS] Error procesando mensaje WebSocket:', e.message);
    }
  });

  ws.on('close', () => {
    console.log(`🔌 [WS] Cliente desconectado. Clientes restantes: ${wss.clients.size}`);
  });

  ws.on('error', (err) => {
    console.error('❌ [WS] Error en socket del cliente:', err.message);
  });
});

// Iniciar servidor tras inicializar la base de datos
async function startServer() {
  try {
    console.log('🚀 [STARTUP] Inicializando base de datos PostgreSQL...');
    await initializeDatabase();
  } catch (err) {
    console.warn(
      '⚠️ [STARTUP] Advertencia al inicializar la base de datos (se continuará levantando el servidor en modo resiliente):',
      err.message
    );
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log('====================================================');
    console.log(`🚀 [BACKEND] Servidor Express + WebSocket ACTIVO`);
    console.log(`📡 [HTTP] http://localhost:${PORT}`);
    console.log(`📡 [HTTP-LAN] http://0.0.0.0:${PORT} (Accesible desde red local)`);
    console.log(`⚡ [WS] ws://localhost:${PORT}`);
    console.log(`🐘 [PG] Pool configurado hacia PostgreSQL Render (${process.env.RENDER ? 'Internal' : 'External'})`);
    console.log('====================================================');
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { app, server, pool };
