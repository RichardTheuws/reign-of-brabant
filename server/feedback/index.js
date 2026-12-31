import express from 'express';
import { buildIssue, clientIp, VALID_CATEGORIES } from './lib.js';

const app = express();
const PORT = process.env.PORT || 3007;
const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_REPO = process.env.GITHUB_REPO || 'RichardTheuws/reign-of-brabant';
const GITHUB_API = `https://api.github.com/repos/${GITHUB_REPO}/issues`;

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// --- Rate limiter (in-memory) ---

const rateLimitMap = new Map();

function cleanupRateLimits() {
  const now = Date.now();
  for (const [ip, entry] of rateLimitMap) {
    if (now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
      rateLimitMap.delete(ip);
    }
  }
}

// Cleanup every 10 minutes
setInterval(cleanupRateLimits, 10 * 60 * 1000).unref();

function checkRateLimit(ip) {
  const now = Date.now();
  let entry = rateLimitMap.get(ip);

  if (!entry || now - entry.windowStart > RATE_LIMIT_WINDOW_MS) {
    entry = { windowStart: now, count: 0 };
    rateLimitMap.set(ip, entry);
  }

  entry.count++;
  return entry.count <= RATE_LIMIT_MAX;
}

// --- Middleware ---

app.use(express.json({ limit: '5mb' }));

app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', 'https://reign-of-brabant.nl');
  res.header('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// --- Health check ---

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'rob-feedback', github: GITHUB_TOKEN ? 'configured' : 'missing-token' });
});

// --- POST /report ---

app.post('/report', async (req, res) => {
  try {
    // Rate limit
    const ip = clientIp(req.headers, req.ip);
    if (!checkRateLimit(ip)) {
      return res.status(429).json({
        success: false,
        error: 'Te veel verzoeken. Probeer het over een uur opnieuw.'
      });
    }

    // Validate required fields
    // Zonder JSON-content-type is req.body undefined: dat is een ongeldige melding (400), geen serverfout.
    const { title, description, category, gameState, screenshot } = req.body ?? {};

    if (!title || typeof title !== 'string' || title.trim().length === 0) {
      return res.status(400).json({ success: false, error: 'Titel is verplicht.' });
    }

    // Een melding met alleen een titel is ook bruikbaar (het formulier vraagt bij lof geen tekst).
    if (description != null && typeof description !== 'string') {
      return res.status(400).json({ success: false, error: 'Beschrijving moet tekst zijn.' });
    }

    if (!category || !VALID_CATEGORIES.includes(category)) {
      return res.status(400).json({
        success: false,
        error: `Categorie moet een van: ${VALID_CATEGORIES.join(', ')}`
      });
    }

    // Zonder token kan de dienst niets: 503, zodat het formulier eerlijk meldt dat het niet lukte.
    if (!GITHUB_TOKEN) {
      console.error('[feedback] GITHUB_TOKEN is not set');
      return res.status(503).json({ success: false, error: 'Feedback is tijdelijk niet beschikbaar.' });
    }

    const issuePayload = buildIssue({
      title,
      description,
      category,
      gameState: gameState || {},
      screenshot,
      userAgent: req.headers['user-agent'] || 'onbekend'
    });

    const ghResponse = await fetch(GITHUB_API, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(issuePayload)
    });

    if (!ghResponse.ok) {
      const errorText = await ghResponse.text();
      console.error(`[feedback] GitHub API error ${ghResponse.status}: ${errorText}`);
      return res.status(502).json({ success: false, error: 'Kon issue niet aanmaken.' });
    }

    const issue = await ghResponse.json();

    console.log(`[feedback] Issue #${issue.number} created: ${issue.html_url}`);

    return res.status(201).json({
      success: true,
      issueNumber: issue.number,
      issueUrl: issue.html_url
    });
  } catch (err) {
    console.error('[feedback] Unexpected error:', err);
    return res.status(500).json({ success: false, error: 'Er ging iets mis. Probeer het later opnieuw.' });
  }
});

// --- Start ---

app.listen(PORT, () => {
  console.log(`[feedback] Reign of Brabant feedback API running on port ${PORT}`);
  console.log(`[feedback] GitHub repo: ${GITHUB_REPO}`);
});
