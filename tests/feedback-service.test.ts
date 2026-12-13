/**
 * Feedback-dienst (server/feedback): de aanvraag aan GitHub moet altijd binnen de grenzen van de Issues-API
 * passen. Aanleiding: een screenshot als data-URI maakte de body groter dan 65.536 tekens, GitHub gaf 422 en
 * de melding ging verloren terwijl het formulier "Feedback opgeslagen" zei.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
// @ts-expect-error -- plain JS-module van de dienst, zonder typedefinities
import { buildIssue, clientIp, MAX_BODY, MAX_TITLE, VALID_CATEGORIES } from '../server/feedback/lib.js';

const base = {
  title: 'Boer blijft hangen',
  description: 'Na het bouwen van de schuur loopt de boer niet meer.',
  category: 'bug',
  gameState: { version: '0.66.7', faction: 'brabanders', difficulty: 'normaal', elapsedSeconds: 412,
    stats: { unitsProduced: 12, unitsLost: 3, enemiesKilled: 7 }, browser: { resolution: '1920x1080' } },
  screenshot: null,
  userAgent: 'Mozilla/5.0 (test)',
};

describe('feedback-dienst: buildIssue', () => {
  it('maakt titel, labels en body uit een gewone melding', () => {
    const issue = buildIssue(base);
    expect(issue.title).toBe('[Bug] Boer blijft hangen');
    expect(issue.labels).toEqual(['player-report', 'bug']);
    expect(issue.body).toContain('Na het bouwen van de schuur');
    expect(issue.body).toContain('| Versie | v0.66.7 |');
    expect(issue.body).toContain('Eenheden getraind: 12');
  });

  it('blijft binnen de GitHub-grens met een screenshot van productieformaat (3 MB data-URI)', () => {
    const screenshot = `data:image/png;base64,${'A'.repeat(3 * 1024 * 1024)}`;
    const issue = buildIssue({ ...base, screenshot });
    expect(issue.body.length).toBeLessThanOrEqual(MAX_BODY);
    expect(issue.body).not.toContain('data:image');
    expect(issue.body).toContain('screenshot mee');
  });

  it('kapt een te lange titel en beschrijving af', () => {
    const issue = buildIssue({ ...base, title: 'x'.repeat(1000), description: 'y'.repeat(200000) });
    expect(issue.title.length).toBeLessThanOrEqual(MAX_TITLE);
    expect(issue.body.length).toBeLessThanOrEqual(MAX_BODY);
    expect(issue.body).toContain('Ingediend via in-game feedback systeem');
  });

  it('werkt zonder beschrijving en zonder game state', () => {
    const issue = buildIssue({ ...base, description: '', gameState: null, category: 'praise' });
    expect(issue.title).toBe('[Praise] Boer blijft hangen');
    expect(issue.body).toContain('Geen beschrijving meegegeven');
    expect(issue.body).toContain('| Missie | Schermutsel |');
  });

  it('laat waarden uit de browser de tabel niet breken', () => {
    const issue = buildIssue({ ...base, gameState: { faction: 'a | b\n| c |', version: 'z'.repeat(5000) } });
    const row = issue.body.split('\n').find((l: string) => l.startsWith('| Factie |'))!;
    expect(row.split('|').length).toBe(4); // precies twee cellen, geen extra scheiding of regel
    expect(row).toMatch(/a\s+b\s+c/);
    expect(issue.body.length).toBeLessThan(2000);
  });

  it('kent de vier categorieën van het formulier', () => {
    expect(VALID_CATEGORIES).toEqual(['bug', 'balance', 'feature', 'praise']);
  });
});

describe('feedback-dienst: clientIp', () => {
  it('vertrouwt CF-Connecting-IP boven een meegestuurde X-Forwarded-For', () => {
    expect(clientIp({ 'cf-connecting-ip': '203.0.113.9', 'x-forwarded-for': '1.2.3.4, 10.0.0.1' }, '::1')).toBe('203.0.113.9');
  });
  it('neemt zonder Cloudflare het laatste adres van X-Forwarded-For (dat zet de proxy)', () => {
    expect(clientIp({ 'x-forwarded-for': '1.2.3.4, 198.51.100.7' }, '::1')).toBe('198.51.100.7');
  });
  it('valt terug op het socket-adres', () => {
    expect(clientIp({}, '::1')).toBe('::1');
  });
});

describe('feedback-formulier', () => {
  const src = readFileSync(resolve(__dirname, '../src/ui/FeedbackReporter.ts'), 'utf8');
  it('bedankt niet voor een melding die niet is aangekomen', () => {
    expect(src).not.toContain('Feedback opgeslagen');
    expect(src).toContain('Je feedback is niet aangekomen');
  });
  it('stuurt naar het pad dat Caddy naar rob-feedback doorzet', () => {
    expect(src).toContain("fetch('/api/feedback/report'");
  });
});
