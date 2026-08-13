const express = require('express');
const cors = require('cors');
const path = require('path');
const fs = require('fs');
const { Redis } = require('@upstash/redis');

const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ============================================================
// CONFIGURATION
// ============================================================
// Mot de passe admin — À CHANGER avant de déployer, via variable
// d'environnement ADMIN_PASSWORD sur Render (Settings > Environment).
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'change-moi-avant-le-lancement';
const PORT = process.env.PORT || 3000;
const DB_FILE = path.join(__dirname, 'data.json');

// Barème des actions, fidèle au système de points du Challenge 100K
const ACTIONS_CATALOG = [
  { key: 'niche', label: 'Trouver une niche', points: 10 },
  { key: 'produit', label: 'Créer son produit', points: 15 },
  { key: 'offre', label: 'Créer une offre', points: 15 },
  { key: 'contenus', label: 'Publier 3 contenus', points: 15 },
  { key: 'prospects', label: 'Obtenir 10 prospects', points: 15 },
  { key: 'vente1', label: 'Première vente', points: 25 },
  { key: 'ventes3', label: '3 ventes', points: 40 },
  { key: 'ventes5', label: '5 ventes', points: 60 },
  { key: 'ventes10', label: '10 ventes', points: 100 },
];

// ============================================================
// BASE DE DONNÉES
// ============================================================
// En production (Render), les données sont stockées sur Upstash Redis :
// gratuit, sans expiration, et surtout PERSISTANT — contrairement au
// disque local de Render qui est effacé à chaque redémarrage du service
// (ce qui arrive automatiquement sur le plan Free après inactivité).
//
// Pour que ça marche, deux variables d'environnement doivent être
// définies sur Render : UPSTASH_REDIS_REST_URL et UPSTASH_REDIS_REST_TOKEN
// (récupérables sur le dashboard Upstash, après création d'une base Redis).
//
// En local (sur ton PC, sans ces variables), le site utilise automatiquement
// un simple fichier data.json — pratique pour tester sans compte Upstash.
const DB_KEY = 'challenge100k:db';
const useRedis = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);

const redis = useRedis
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null;

if (!useRedis) {
  console.warn('⚠️  UPSTASH_REDIS_REST_URL / UPSTASH_REDIS_REST_TOKEN absentes — utilisation du fichier local data.json (mode développement uniquement, les données seront perdues sur Render).');
}

const EMPTY_DB = { nextId: 1, participants: [] };

async function loadDB() {
  if (useRedis) {
    try {
      const data = await redis.get(DB_KEY);
      if (!data) return { ...EMPTY_DB };
      // Le client @upstash/redis retourne déjà l'objet désérialisé
      return typeof data === 'string' ? JSON.parse(data) : data;
    } catch (e) {
      console.error('Erreur de lecture Upstash Redis :', e);
      return { ...EMPTY_DB };
    }
  }

  if (!fs.existsSync(DB_FILE)) {
    return { ...EMPTY_DB };
  }
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
  } catch (e) {
    console.error('Erreur de lecture de data.json, réinitialisation.', e);
    return { ...EMPTY_DB };
  }
}

async function saveDB(db) {
  if (useRedis) {
    await redis.set(DB_KEY, JSON.stringify(db));
    return;
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

// ============================================================
// HELPERS
// ============================================================
function generateCode(db) {
  let code;
  do {
    code = String(Math.floor(1000 + Math.random() * 9000)); // code à 4 chiffres
  } while (db.participants.some((p) => p.code === code));
  return code;
}

function actionPoints(key) {
  const a = ACTIONS_CATALOG.find((x) => x.key === key);
  return a ? a.points : 0;
}

function getParticipantDetail(participant) {
  const actionsPointsTotal = participant.actions.reduce((sum, key) => sum + actionPoints(key), 0);
  const bonusPointsTotal = participant.bonuses.reduce((sum, b) => sum + b.points, 0);
  const total = actionsPointsTotal + bonusPointsTotal;

  const completedKeys = new Set(participant.actions);
  const actionsDetail = ACTIONS_CATALOG.map((a) => ({
    ...a,
    completed: completedKeys.has(a.key),
  }));

  return {
    id: participant.id,
    code: participant.code,
    name: participant.name,
    phone: participant.phone,
    total,
    actions: actionsDetail,
    bonuses: [...participant.bonuses].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

function requireAdmin(req, res, next) {
  const password = req.header('x-admin-password');
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Mot de passe admin invalide.' });
  }
  next();
}

// ============================================================
// ROUTES PUBLIQUES
// ============================================================

// Classement général, trié par points décroissants
app.get('/api/classement', async (req, res) => {
  const db = await loadDB();
  const ranking = db.participants
    .map(getParticipantDetail)
    .sort((a, b) => b.total - a.total)
    .map((p, i) => ({
      rank: i + 1,
      name: p.name,
      total: p.total,
    }));
  res.json({ ranking, updatedAt: new Date().toISOString() });
});

// Espace personnel d'un élève via son code à 4 chiffres
app.get('/api/participant/:code', async (req, res) => {
  const db = await loadDB();
  const participant = db.participants.find((p) => p.code === req.params.code);
  if (!participant) {
    return res.status(404).json({ error: "Code introuvable. Vérifie ton code participant." });
  }
  const detail = getParticipantDetail(participant);

  const all = db.participants.map(getParticipantDetail).sort((a, b) => b.total - a.total);
  const rank = all.findIndex((p) => p.id === participant.id) + 1;

  res.json({ ...detail, rank, totalParticipants: all.length });
});

// ============================================================
// ROUTES ADMIN (protégées par mot de passe)
// ============================================================

app.post('/api/admin/login', async (req, res) => {
  const { password } = req.body;
  if (password !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: 'Mot de passe incorrect.' });
  }
  res.json({ ok: true });
});

app.get('/api/admin/catalog', requireAdmin, async (req, res) => {
  res.json({ catalog: ACTIONS_CATALOG });
});

app.get('/api/admin/participants', requireAdmin, async (req, res) => {
  const db = await loadDB();
  const detailed = db.participants
    .slice()
    .reverse()
    .map(getParticipantDetail)
    .sort((a, b) => b.total - a.total);
  res.json({ participants: detailed });
});

app.post('/api/admin/participants', requireAdmin, async (req, res) => {
  const { name, phone } = req.body;
  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Le nom est obligatoire.' });
  }
  const db = await loadDB();
  const code = generateCode(db);
  const participant = {
    id: db.nextId++,
    code,
    name: name.trim(),
    phone: phone ? phone.trim() : null,
    createdAt: new Date().toISOString(),
    actions: [],
    bonuses: [],
  };
  db.participants.push(participant);
  await saveDB(db);

  res.json({ participant: getParticipantDetail(participant) });
});

app.delete('/api/admin/participants/:id', requireAdmin, async (req, res) => {
  const db = await loadDB();
  const id = Number(req.params.id);
  db.participants = db.participants.filter((p) => p.id !== id);
  await saveDB(db);
  res.json({ ok: true });
});

// Coche / décoche une action pour un participant — les points se recalculent automatiquement
app.post('/api/admin/actions/toggle', requireAdmin, async (req, res) => {
  const { participantId, actionKey, completed } = req.body;

  if (!ACTIONS_CATALOG.some((a) => a.key === actionKey)) {
    return res.status(400).json({ error: 'Action inconnue.' });
  }

  const db = await loadDB();
  const participant = db.participants.find((p) => p.id === Number(participantId));
  if (!participant) {
    return res.status(404).json({ error: 'Participant introuvable.' });
  }

  if (completed) {
    if (!participant.actions.includes(actionKey)) {
      participant.actions.push(actionKey);
    }
  } else {
    participant.actions = participant.actions.filter((k) => k !== actionKey);
  }

  await saveDB(db);
  res.json({ participant: getParticipantDetail(participant) });
});

// Ajoute un bonus manuel (qualité, originalité, régularité...)
app.post('/api/admin/bonus', requireAdmin, async (req, res) => {
  const { participantId, points, reason } = req.body;
  if (!points || isNaN(points)) {
    return res.status(400).json({ error: 'Le nombre de points est invalide.' });
  }

  const db = await loadDB();
  const participant = db.participants.find((p) => p.id === Number(participantId));
  if (!participant) {
    return res.status(404).json({ error: 'Participant introuvable.' });
  }

  participant.bonuses.push({
    id: db.nextId++,
    points: Number(points),
    reason: reason || null,
    createdAt: new Date().toISOString(),
  });

  await saveDB(db);
  res.json({ participant: getParticipantDetail(participant) });
});

app.delete('/api/admin/bonus/:id', requireAdmin, async (req, res) => {
  const db = await loadDB();
  const bonusId = Number(req.params.id);
  db.participants.forEach((p) => {
    p.bonuses = p.bonuses.filter((b) => b.id !== bonusId);
  });
  await saveDB(db);
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Dashboard Challenge 100K en écoute sur le port ${PORT}`);
});
