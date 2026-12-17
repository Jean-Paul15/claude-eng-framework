import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, describe, it } from 'node:test';
import { isStanding, listRequests, recordRequest, refersBack } from '../src/app/fil.js';
import { BrainStore } from '../src/brain/store.js';
import { cli, rm, runtimeHook, sandbox } from './helpers.js';

const dirs: string[] = [];
after(() => dirs.forEach(rm));

function project(): string {
  const dir = sandbox('web-shop');
  dirs.push(dir);
  assert.equal(cli(dir, ['init', '--yes']).code, 0);
  return dir;
}
type Ctx = { hookSpecificOutput?: { additionalContext?: string } };
const say = (dir: string, prompt: string, session = 's1') => (JSON.parse(runtimeHook(dir, 'user-prompt', { session_id: session, prompt }).stdout || '{}') as Ctx).hookSpecificOutput?.additionalContext ?? '';
const resume = (dir: string, source = 'compact') => (JSON.parse(runtimeHook(dir, 'session-start', { session_id: 's2', source }).stdout || '{}') as Ctx).hookSpecificOutput?.additionalContext ?? '';
const json = <T>(dir: string, args: string[]): T => {
  const r = cli(dir, [...args, '--json']);
  assert.equal(r.code, 0, r.stderr);
  return JSON.parse(r.stdout) as T;
};

describe("fil de l'humain : ses demandes survivent à la compaction", () => {
  it('seuls les vrais messages sont gardés, secrets masqués, sans doublon', () => {
    const dir = project();
    const store = new BrainStore(dir);
    for (const noise of ['oui', 'continue stp', '/ceng-orchestrate', '<task-notification>agent fini</task-notification>']) assert.equal(recordRequest(store, noise), undefined, noise);
    const r = recordRequest(store, 'ajoute la page de paiement avec la clé sk_live_abcdefghijklmnopqrstuvwx en test');
    assert.ok(r);
    assert.doesNotMatch(r.text, /sk_live_abcdefghijklmnopqrstuvwx/);
    assert.equal(recordRequest(store, 'ajoute la page de paiement avec la clé sk_live_abcdefghijklmnopqrstuvwx en test'), undefined, 'même message renvoyé');
    assert.equal(listRequests(store).length, 1);
  });

  it('consignes durables et renvois à ce qui a déjà été dit : reconnus', () => {
    assert.ok(isStanding("désormais augmente le numéro de version à chaque build"));
    assert.ok(isStanding("à chaque version, mets à jour le changelog"));
    assert.ok(!isStanding("il oublie toujours le fil et tout"));
    assert.ok(refersBack("comme je l'ai dit, le vendeur doit voir ses ventes"));
    assert.ok(refersBack("n'oublie pas le son par défaut"));
    assert.ok(!refersBack('ajoute la page panier'));
  });

  it('au retour (compaction, nouvelle session) : consignes et demandes ouvertes, dans ses mots', () => {
    const dir = project();
    assert.match(say(dir, 'désormais augmente le numéro de version à chaque build livré'), /Consigne durable enregistrée \(D-0001\)/);
    say(dir, 'refais la page vendeur avec le tableau des ventes du mois et le bouton export');
    const brief = resume(dir);
    assert.match(brief, /Consignes durables de l'humain[\s\S]*augmente le numéro de version/);
    assert.match(brief, /Demandes de l'humain encore ouvertes \(1\)[\s\S]*page vendeur avec le tableau des ventes/);
    assert.ok(fs.existsSync(path.join(dir, '.ceng', 'brain', 'FIL.md')));
  });

  it('« comme je l\'ai dit » : ses mots passés sont rappelés tout de suite', () => {
    const dir = project();
    say(dir, 'la page vendeur doit montrer le tableau des ventes du mois avec un export CSV');
    const note = say(dir, "comme je l'ai dit, la page vendeur doit avoir le tableau des ventes", 's9');
    assert.match(note, /L'humain renvoie à ce qu'il a déjà dit[\s\S]*D-0001[\s\S]*export CSV/);
  });

  it('clore : faite (rattachée à une fonctionnalité), abandonnée avec raison, consigne retirée', () => {
    const dir = project();
    say(dir, 'refais la page vendeur avec le tableau des ventes du mois et le bouton export');
    say(dir, 'ajoute aussi un mode hors ligne pour les livreurs sur le terrain');
    const f = json<{ id: string }>(dir, ['feature', 'add', '--name', 'Page vendeur', '--summary', 'ventes du mois']);
    assert.equal(cli(dir, ['fil', 'done', 'D-0001', '--feature', f.id]).code, 0);
    assert.notEqual(cli(dir, ['fil', 'drop', 'D-0002']).code, 0, 'raison obligatoire');
    assert.equal(cli(dir, ['fil', 'drop', 'D-0002', '--reason', 'reporté par l\'humain']).code, 0);
    assert.match(cli(dir, ['feature', 'show', f.id]).stdout, /Demandes de l'humain \(ses mots\)[\s\S]*tableau des ventes/);
    assert.doesNotMatch(resume(dir), /Demandes de l'humain encore ouvertes/);
    say(dir, 'désormais tous les textes en tutoiement dans toute l\'application');
    assert.equal(cli(dir, ['fil', 'unkeep', 'D-0003']).code, 0);
    assert.doesNotMatch(resume(dir), /tutoiement/);
  });
});

describe('fonctionnalités tenues à jour et transmises aux agents', () => {
  it('une tâche de fonctionnalité nouvelle entre au registre ; le brief porte consignes et exigences', () => {
    const dir = project();
    say(dir, 'désormais augmente le numéro de version à chaque build livré');
    const t = json<{ id: string; feature?: string }>(dir, ['task', 'add', '--title', 'Tableau des ventes vendeur', '--kind', 'feature', '--files', 'src/seller/**']);
    assert.match(t.feature ?? '', /^F-\d+$/);
    say(dir, 'le tableau des ventes vendeur doit pouvoir filtrer par semaine et par mois');
    assert.equal(cli(dir, ['fil', 'done', 'D-0002', '--feature', t.feature!]).code, 0);
    const brief = cli(dir, ['brief', t.id]);
    assert.equal(brief.code, 0, brief.stderr);
    assert.match(brief.stdout, /Consignes durables[\s\S]*numéro de version/);
    assert.match(brief.stdout, /Exigences de l'humain pour F-\d+[\s\S]*filtrer par semaine/);
  });
});
