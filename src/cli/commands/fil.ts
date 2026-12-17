import * as path from 'node:path';
import { getFeature } from '../../app/features.js';
import { clip, closeRequests, listRequests, openRequests, setStanding, standingRequests, type HumanRequest } from '../../app/fil.js';
import { BrainStore } from '../../brain/store.js';
import { out, parse, requireStr, str, UsageError } from '../args.js';

const USAGE = 'Usage : ceng fil [list] | show <D-…> | done <D-…>… [--feature F-…] [--note "…"] | drop <D-…>… --reason "…" | keep <D-…>… | unkeep <D-…>…';

const row = (r: HumanRequest) => `${r.id} ${r.at.slice(0, 10)} ${r.standing ? '[consigne] ' : ''}« ${clip(r.text, 160)} »`;

/**
 * `ceng fil` — le fil de l'humain : ses demandes dans ses mots, ouvertes jusqu'à ce qu'elles soient faites ou abandonnées, et ses
 * consignes durables. Enregistré automatiquement à chaque message ; l'orchestrateur ne fait que clore et trier.
 */
export function filCommand(argv: string[]): void {
  const [first, ...rest] = argv;
  const sub = first && !first.startsWith('-') ? first : 'list';
  const p = parse(sub === first ? rest : argv, { dir: { type: 'string' }, feature: { type: 'string' }, note: { type: 'string' }, reason: { type: 'string' }, all: { type: 'boolean' } });
  const store = new BrainStore(path.resolve(str(p, 'dir') ?? process.cwd()));
  store.requireInitialized();
  const ids = p.positionals;
  const need = () => {
    if (!ids.length) throw new UsageError(USAGE);
    return ids;
  };
  switch (sub) {
    case 'list': {
      const standing = standingRequests(store);
      const open = openRequests(store);
      const all = p.values['all'] ? listRequests(store) : [...standing, ...open];
      out(p, all.length ? [
        ...(standing.length ? [`Consignes durables (${standing.length}) :`, ...standing.map((r) => `  ${row(r)}`)] : []),
        ...(open.length ? [`Demandes ouvertes (${open.length}) :`, ...open.map((r) => `  ${row(r)}`)] : []),
        ...(p.values['all'] ? ['Toutes :', ...all.map((r) => `  ${row(r)} — ${r.status}`)] : []),
      ].join('\n') : 'Fil vide : aucune demande ouverte ni consigne durable.', all);
      return;
    }
    case 'show': {
      const wanted = new Set(need().map((i) => i.toUpperCase()));
      const found = listRequests(store).filter((r) => wanted.has(r.id));
      if (!found.length) throw new UsageError(`Demande introuvable : ${[...wanted].join(', ')}`);
      out(p, found.map((r) => `${r.id} (${r.at.slice(0, 16).replace('T', ' ')}) ${r.status}${r.standing ? ', consigne durable' : ''}${r.feature ? ` · ${r.feature}` : ''}\n${r.text}${r.note ? `\nNote : ${r.note}` : ''}`).join('\n\n'), found);
      return;
    }
    case 'done': {
      const feature = str(p, 'feature');
      if (feature) getFeature(store, feature);
      const closed = closeRequests(store, need(), 'done', str(p, 'note'), feature);
      out(p, `${closed.map((r) => r.id).join(', ')} faite(s)${feature ? `, rattachée(s) à ${feature.toUpperCase()}` : ''}.`, closed);
      return;
    }
    case 'drop': {
      const closed = closeRequests(store, need(), 'dropped', requireStr(p, 'reason'));
      out(p, `${closed.map((r) => r.id).join(', ')} abandonnée(s) : ${str(p, 'reason')}`, closed);
      return;
    }
    case 'keep':
    case 'unkeep': {
      const changed = setStanding(store, need(), sub === 'keep');
      out(p, sub === 'keep' ? `${changed.map((r) => r.id).join(', ')} : consigne durable, rappelée à chaque session.` : `${changed.map((r) => r.id).join(', ')} : n'est plus une consigne durable.`, changed);
      return;
    }
    default:
      throw new UsageError(USAGE);
  }
}
