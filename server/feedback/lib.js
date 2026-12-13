// Pure hulpfuncties van de feedback-dienst: geen Express, geen netwerk. Getest in tests/feedback-service.test.ts.

export const VALID_CATEGORIES = ['bug', 'balance', 'feature', 'praise'];

// Grenzen van de GitHub Issues-API: titel 256 tekens, body 65.536 tekens.
export const MAX_TITLE = 256;
export const MAX_BODY = 65536;
const MAX_DESCRIPTION = 20000;
const MAX_FIELD = 200;

/**
 * Het adres van de bezoeker. Verkeer komt via Cloudflare en Caddy: CF-Connecting-IP zet Cloudflare zelf,
 * het eerste deel van X-Forwarded-For kan de bezoeker meesturen en is dus niet te vertrouwen als sleutel.
 */
export function clientIp(headers, fallback) {
  const cf = headers['cf-connecting-ip'];
  if (typeof cf === 'string' && cf.trim()) return cf.trim();
  const xff = headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',').pop().trim();
  return fallback || 'onbekend';
}

export function capitalize(str) {
  return str.charAt(0).toUpperCase() + str.slice(1);
}

// Waarden uit de browser komen in een markdown-tabel: één regel, geen celscheiding, begrensde lengte.
function cell(value, fallback = 'onbekend') {
  if (value == null || value === '') return fallback;
  return String(value).replace(/[\r\n|]+/g, ' ').slice(0, MAX_FIELD);
}

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/** Bouwt de aanvraag voor de GitHub Issues-API. De uitkomst past altijd binnen de grenzen van GitHub. */
export function buildIssue({ title, description, category, gameState, screenshot, userAgent }) {
  const gs = gameState && typeof gameState === 'object' ? gameState : {};
  const stats = gs.stats && typeof gs.stats === 'object' ? gs.stats : {};
  const browser = gs.browser && typeof gs.browser === 'object' ? gs.browser : {};
  const text = (description || '').trim();

  let body = `## ${capitalize(category)}: Speler Rapport

### Beschrijving
${text ? truncate(text, MAX_DESCRIPTION) : '_Geen beschrijving meegegeven._'}

### Game State
| | |
|---|---|
| Versie | v${cell(gs.version)} |
| Factie | ${cell(gs.faction)} |
| Moeilijkheid | ${cell(gs.difficulty)} |
| Speeltijd | ${gs.elapsedSeconds != null ? `${cell(gs.elapsedSeconds)}s` : 'onbekend'} |
| Missie | ${cell(gs.mission, 'Schermutsel')} |

### Stats
- Eenheden getraind: ${cell(stats.unitsProduced, '?')}
- Verloren: ${cell(stats.unitsLost, '?')}
- Vijanden verslagen: ${cell(stats.enemiesKilled, '?')}

### Browser
${cell(userAgent)}
${cell(browser.resolution)}`;

  // Een screenshot komt binnen als data-URI van al snel een paar MB. GitHub toont data-URI's niet en weigert een
  // body boven de 65.536 tekens (422), waardoor de hele melding verloren ging. Hij gaat dus niet mee in het issue.
  if (screenshot && typeof screenshot === 'string' && screenshot.length > 100) {
    body += `

_De speler stuurde een screenshot mee (${Math.round(screenshot.length / 1024)} kB). Die past niet in een issue en is niet bewaard._`;
  }

  body += `

---
*Ingediend via in-game feedback systeem*`;

  return {
    title: truncate(`[${capitalize(category)}] ${title.trim().replace(/\s+/g, ' ')}`, MAX_TITLE),
    body: truncate(body, MAX_BODY),
    labels: ['player-report', category]
  };
}
