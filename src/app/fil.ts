import { readJson, writeJsonAtomic, writeTextAtomic } from '../infra/fs.js';
import { redact } from '../domain/secrets.js';
import { scoreWords, tokenize, expandTerms } from '../domain/similarity.js';
import type { BrainStore } from '../brain/store.js';

/**
 * Fil de l'humain : chacune de ses demandes, dans ses mots, gardée hors de la conversation. Sans lui, une compaction ou une
 * nouvelle session perd ce qu'il a demandé et l'oblige à le répéter (« n'oublie pas… », « comme je l'ai dit… »).
 *  - une demande reste ouverte jusqu'à `ceng fil done` (fait) ou `ceng fil drop` (abandonnée, avec la raison) ;
 *  - une consigne durable (« désormais… », « à chaque version… ») est rappelée à chaque session jusqu'à son retrait.
 * Source : `.ceng/brain/fil.json`, vue lisible `FIL.md`. Secrets masqués avant écriture.
 */

export type RequestStatus = 'open' | 'done' | 'dropped';

export interface HumanRequest {
  id: string;
  at: string;
  session?: string;
  text: string;
  status: RequestStatus;
  /** Consigne qui vaut pour la suite, pas seulement pour ce tour. */
  standing: boolean;
  note?: string;
  feature?: string;
  closedAt?: string;
}

/** Longueur gardée d'un message (un long cahier collé garde son début ; le reste vit dans la transcription). */
const MAX_TEXT = 4000;
/** Au-delà, les plus anciennes demandes closes sont oubliées (les ouvertes et les consignes restent). */
const MAX_CLOSED = 300;
/** Une consigne qui vaut pour la suite se reconnaît à ces tournures. */
const STANDING = /(?<!\p{L})(d[ée]sormais|dor[ée]navant|[àa] partir de maintenant|[àa] chaque (fois|build|version|commit|livraison|session|d[ée]ploiement|mise en ligne)|par d[ée]faut|plus jamais|retiens (bien )?que|souviens[- ]toi|garde (bien )?en t[êe]te|tout le temps)(?!\p{L})/iu;
/** L'humain renvoie à ce qu'il a déjà dit : il faut lui retrouver ses mots plutôt que lui faire répéter. */
const BACK_REFERENCE = /comme je (te |l['’] ?)?(l['’] ?)?ai dit|je (te |t['’] ?)(l['’] ?)?(ai|avais) (d[ée]j[àa] )?dit|d[ée]j[àa] (dit|demand[ée])|on avait dit|tu as oubli[ée]|t['’]as oubli[ée]|n['’]oublie pas|je (te )?rappelle|rappelle[- ]toi/i;

const file = (store: BrainStore) => `${store.paths.brain}/fil.json`;

export const listRequests = (store: BrainStore): HumanRequest[] => readJson<HumanRequest[]>(file(store)) ?? [];
export const openRequests = (store: BrainStore): HumanRequest[] => listRequests(store).filter((r) => r.status === 'open' && !r.standing);
export const standingRequests = (store: BrainStore): HumanRequest[] => listRequests(store).filter((r) => r.standing && r.status !== 'dropped');
/** Demandes rattachées à une fonctionnalité : ses exigences dans ses mots, à relire avant de la modifier. */
export const requestsOf = (store: BrainStore, featureId: string): HumanRequest[] => listRequests(store).filter((r) => r.feature === featureId.toUpperCase());
export const isStanding = (text: string): boolean => STANDING.test(text);
export const refersBack = (text: string): boolean => BACK_REFERENCE.test(text);

function save(store: BrainStore, all: HumanRequest[]): void {
  const closed = all.filter((r) => r.status !== 'open' && !r.standing);
  const drop = new Set(closed.slice(0, Math.max(0, closed.length - MAX_CLOSED)).map((r) => r.id));
  const kept = all.filter((r) => !drop.has(r.id));
  writeJsonAtomic(file(store), kept);
  writeTextAtomic(`${store.paths.brain}/FIL.md`, renderFil(kept));
}

function nextId(all: readonly HumanRequest[]): string {
  const max = all.reduce((m, r) => Math.max(m, Number(/D-(\d+)/.exec(r.id)?.[1] ?? 0)), 0);
  return `D-${String(max + 1).padStart(4, '0')}`;
}

/** Coupe à une limite de mot, jamais au milieu d'un mot. */
export function clip(text: string, max: number): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).trim()}…`;
}

/** Message qui n'est pas une demande de l'humain : commande, message système, réponse d'un mot. */
function notARequest(text: string): boolean {
  const t = text.trim();
  return !t || t.startsWith('/') || t.startsWith('<') || t.startsWith('[ceng]') || new Set(tokenize(t)).size < 4;
}

/** Enregistre un message de l'humain ; rien pour une réponse courte (« oui », « continue ») ou un message système. */
export function recordRequest(store: BrainStore, prompt: string, sessionId?: string, at = new Date()): HumanRequest | undefined {
  if (notARequest(prompt)) return undefined;
  const all = listRequests(store);
  const text = redact(prompt.trim()).slice(0, MAX_TEXT);
  const last = all.at(-1);
  if (last && last.text === text) return undefined; // même message renvoyé (relance, reprise)
  const r: HumanRequest = { id: nextId(all), at: at.toISOString(), ...(sessionId ? { session: sessionId } : {}), text, status: 'open', standing: isStanding(text) };
  save(store, [...all, r]);
  return r;
}

function update(store: BrainStore, ids: readonly string[], fn: (r: HumanRequest) => void): HumanRequest[] {
  const all = listRequests(store);
  const wanted = new Set(ids.map((i) => i.toUpperCase()));
  const hit = all.filter((r) => wanted.has(r.id));
  const missing = [...wanted].filter((id) => !hit.some((r) => r.id === id));
  if (missing.length) throw new Error(`Demande introuvable : ${missing.join(', ')} (\`ceng fil\`).`);
  hit.forEach(fn);
  save(store, all);
  return hit;
}

export function closeRequests(store: BrainStore, ids: readonly string[], status: 'done' | 'dropped', note?: string, feature?: string): HumanRequest[] {
  if (status === 'dropped' && !note?.trim()) throw new Error('--reason obligatoire : pourquoi cette demande est abandonnée.');
  const at = new Date().toISOString();
  return update(store, ids, (r) => {
    r.status = status;
    r.closedAt = at;
    if (status === 'dropped') r.standing = false;
    if (note?.trim()) r.note = note.trim();
    if (feature) r.feature = feature.toUpperCase();
  });
}

/** Marque une consigne durable, ou la retire : retirée, elle ne s'applique plus et n'est donc plus une demande ouverte. */
export function setStanding(store: BrainStore, ids: readonly string[], on: boolean): HumanRequest[] {
  const at = new Date().toISOString();
  return update(store, ids, (r) => {
    r.standing = on;
    if (on) {
      r.status = 'open';
      delete r.closedAt;
    } else if (r.status === 'open') {
      r.status = 'done';
      r.closedAt = at;
      r.note = r.note ?? 'consigne retirée';
    }
  });
}

/** Demandes passées qui ressemblent à ce message (pour « comme je l'ai dit » : lui retrouver ses mots). */
export function earlierRequests(store: BrainStore, prompt: string, limit = 3): HumanRequest[] {
  const terms = expandTerms(prompt);
  if (!terms.exact.size) return [];
  const all = listRequests(store).filter((r) => r.text !== redact(prompt.trim()).slice(0, MAX_TEXT));
  return all
    .map((r) => ({ r, score: scoreWords(tokenize(r.text), terms) }))
    .filter((x) => x.score >= 3)
    .sort((a, b) => b.score - a.score || b.r.at.localeCompare(a.r.at))
    .slice(0, limit)
    .map((x) => x.r);
}

const line = (r: HumanRequest, max: number) => `- ${r.id} (${r.at.slice(0, 10)}) « ${clip(r.text, max)} »`;

export function renderFil(all: readonly HumanRequest[]): string {
  const standing = all.filter((r) => r.standing && r.status !== 'dropped');
  const open = all.filter((r) => r.status === 'open' && !r.standing);
  const closed = all.filter((r) => r.status !== 'open' && !r.standing).slice(-30).reverse();
  return [
    "# Fil de l'humain",
    '<!-- Généré par ceng (`ceng fil …`) : ne pas éditer à la main. Ses mots exacts, secrets masqués. -->',
    '',
    `## Consignes durables (${standing.length})`,
    ...(standing.length ? standing.map((r) => line(r, 400)) : ['_aucune_']),
    '',
    `## Demandes ouvertes (${open.length})`,
    ...(open.length ? open.map((r) => line(r, 600)) : ['_aucune_']),
    '',
    '## Closes récemment',
    ...(closed.length ? closed.map((r) => `${line(r, 160)} — ${r.status === 'done' ? 'faite' : 'abandonnée'}${r.note ? ` : ${r.note}` : ''}${r.feature ? ` · ${r.feature}` : ''}`) : ['_aucune_']),
    '',
  ].join('\n');
}

/**
 * Lignes du brief de reprise : consignes durables puis demandes ouvertes, dans ses mots. C'est ce qui évite à l'humain de répéter
 * après une compaction ou une nouvelle session.
 */
export function filBrief(store: BrainStore, maxOpen = 8, maxStanding = 10): string[] {
  const standing = standingRequests(store).slice(-maxStanding);
  const open = openRequests(store);
  const shown = open.slice(-maxOpen);
  const parts: string[] = [];
  if (standing.length) parts.push(`Consignes durables de l'humain (valent pour tout le travail, workers compris) :\n${standing.map((r) => line(r, 220)).join('\n')}`);
  if (shown.length) {
    parts.push(
      `Demandes de l'humain encore ouvertes (${open.length}${open.length > shown.length ? `, les ${shown.length} plus récentes ; toutes dans .ceng/brain/FIL.md` : ''}) : ` +
        `les terminer, puis \`ceng fil done <D-…> [--feature F-…]\` ; abandonnée : \`ceng fil drop <D-…> --reason "…"\`.\n${shown.map((r) => line(r, 220)).join('\n')}`,
    );
  }
  return parts;
}
