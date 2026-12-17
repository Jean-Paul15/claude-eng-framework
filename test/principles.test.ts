import { strict as assert } from 'node:assert';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { after, describe, it } from 'node:test';
import { checkCode } from '../src/domain/code-check.js';
import { classifyCommand } from '../src/domain/guardrails.js';
import { DEFAULT_PRINCIPLES, WORKER_RULES } from '../src/domain/principles.js';
import { mergeSettings, NO_ATTRIBUTION, stripFramework, type ClaudeSettings } from '../src/generation/settings.js';
import { cli, rm, runtimeHook, sandbox } from './helpers.js';

const dirs: string[] = [];
after(() => dirs.forEach(rm));
const ROOT = path.resolve(import.meta.dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ctx = { autonomy: 'high' as const, protectedBranches: ['main'] };

function project(example = 'web-shop'): string {
  const dir = sandbox(example);
  dirs.push(dir);
  assert.equal(cli(dir, ['init', '--yes']).code, 0);
  return dir;
}

describe('principes par défaut : présents là où les agents les lisent', () => {
  it('le bloc CLAUDE.md généré contient chaque principe', () => {
    const dir = project();
    const md = fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
    assert.match(md, /### Principes par défaut/);
    for (const p of DEFAULT_PRINCIPLES) assert.ok(md.includes(p), p);
  });

  it('chaque brief de délégation recopie les règles des workers et demande `verified:`', () => {
    const dir = project();
    const add = cli(dir, ['task', 'add', '--title', 'Panier', '--kind', 'feature', '--files', 'src/cart/**', '--json']);
    assert.equal(add.code, 0, add.stderr);
    const id = (JSON.parse(add.stdout) as { id: string }).id;
    const brief = cli(dir, ['brief', id]);
    assert.equal(brief.code, 0, brief.stderr);
    for (const r of WORKER_RULES) assert.ok(brief.stdout.includes(r), r);
    assert.match(brief.stdout, /verified:/);
  });

  it('le détail des 62 principes est livré dans la skill de l\'orchestrateur', () => {
    const text = read('core/skills/ceng-orchestrate/principles.md');
    for (let n = 0; n <= 61; n++) assert.match(text, new RegExp(`^\\*\\*${n}\\. `, 'm'), `principe ${n}`);
    assert.doesNotMatch(text, /Preuve :/, 'les preuves restent dans docs/lessons');
    assert.match(read('core/skills/ceng-orchestrate/SKILL.md'), /principles\.md/);
  });

  it('relecteurs et workers : checklist et champ `verified:`', () => {
    assert.match(read('core/agents/ceng-reviewer.md'), /Principes par défaut à vérifier/);
    assert.match(read('core/agents/ceng-quality-auditor.md'), /look IA/);
    for (const a of ['builder', 'engineer', 'frontend-executor', 'principal', 'tester']) assert.match(read(`core/agents/ceng-${a}.md`), /^verified: /m, a);
  });
});

describe('garde-fous d\'hygiène du dépôt', () => {
  const heredoc = "git commit -m \"$(cat <<'EOF'\nfeat: panier\n\nCo-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>\nEOF\n)\"";

  it('mention d\'IA dans un commit ou une pull request : refusée', () => {
    for (const c of [heredoc, 'gh pr create --title x --body "Résumé\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)"', 'git commit -m "x" -m "Co-authored-by: claude <noreply@anthropic.com>"']) {
      const v = classifyCommand(c, ctx);
      assert.equal(v.class, 'forbidden', c);
      assert.equal(v.rule, 'ai-attribution');
    }
  });

  it('commits ordinaires et simples recherches : libres', () => {
    for (const c of ['git commit -m "feat: panier"', 'git log --grep "Co-Authored-By: Claude"', 'grep -r "Generated with Claude" docs', 'git push -n origin feature/x']) {
      assert.equal(classifyCommand(c, ctx).class, 'autonomous', c);
    }
  });

  it('--no-verify : refusé', () => {
    for (const c of ['git commit --no-verify -m "x"', 'git push --no-verify origin feature/x']) assert.equal(classifyCommand(c, ctx).rule, 'no-verify', c);
  });

  it('les deux règles restent actives en bypass (l\'agent corrige seul), le reste passe', () => {
    const dir = project();
    assert.equal(cli(dir, ['bypass', 'on']).code, 0);
    const bash = (command: string) => (JSON.parse(runtimeHook(dir, 'guard-command', { session_id: 's', cwd: dir, tool_name: 'Bash', tool_input: { command } }).stdout || '{}') as { hookSpecificOutput?: { permissionDecision?: string } }).hookSpecificOutput?.permissionDecision;
    assert.equal(bash(heredoc), 'deny');
    assert.equal(bash('git commit --no-verify -m "x"'), 'deny');
    assert.equal(bash('git push --force origin main'), 'allow');
  });

  it('réglage Claude Code `attribution` vide posé sans écraser celui de l\'utilisateur, retiré à la désinstallation', () => {
    const fresh = mergeSettings(undefined, { autonomy: 'balanced', parallelism: 'subagents' });
    assert.deepEqual(fresh['attribution'], NO_ATTRIBUTION);
    const mine: ClaudeSettings = { attribution: { commit: 'Équipe X', pr: '' } };
    assert.deepEqual(mergeSettings(mine, { autonomy: 'balanced', parallelism: 'subagents' })['attribution'], { commit: 'Équipe X', pr: '' });
    assert.equal(stripFramework(fresh)['attribution'], undefined);
  });
});

describe('preuve avant « done »', () => {
  const stop = (dir: string, message: string, agent = 'ceng-builder') => runtimeHook(dir, 'subagent-stop', { agent_id: 'a1', agent_type: agent, last_assistant_message: message });

  it('un rapport « done » sans `verified:` renvoie l\'agent constater ; avec, il passe', () => {
    const dir = project('api-backend');
    assert.match(stop(dir, 'CENG_REPORT\nstatus: done\ntask: T-0001\ntests: npm test → ok').stdout, /"decision":"block"[\s\S]*verified/);
    assert.equal(stop(dir, 'CENG_REPORT\nstatus: done\ntask: T-0001\nverified: npm test vert, parcours panier capturé').stdout, '');
    assert.equal(stop(dir, 'CENG_REPORT\nstatus: partial\ntask: T-0001').stdout, '', 'partial : rien à prouver');
    assert.equal(stop(dir, 'CENG_REPORT\nstatus: done\nverdict: pass', 'ceng-reviewer').stdout, '', 'relecteur : pas concerné');
  });
});

describe('mode économe à la demande', () => {
  it('l\'humain dit approcher de sa limite : le frein se pose tout seul, une seule fois', () => {
    const dir = project('api-backend');
    const say = (prompt: string) => runtimeHook(dir, 'user-prompt', { session_id: 's', prompt });
    assert.match(say("trop d'agents, je suis proche de ma limite hebdomadaire").stdout, /Mode économe activé/);
    assert.match(cli(dir, ['config', 'throttle']).stdout, /Frein actif/);
    assert.doesNotMatch(say("trop d'agents").stdout, /Mode économe activé/, 'déjà actif');
    assert.equal(cli(dir, ['config', 'throttle', 'off']).code, 0);
    assert.doesNotMatch(say('ajoute le panier').stdout, /Mode économe/);
  });

  it('`config throttle on --hours N` le pose sans validation humaine', () => {
    const dir = project('api-backend');
    const r = cli(dir, ['config', 'throttle', 'on', '--hours', '2']);
    assert.equal(r.code, 0, r.stderr);
    assert.match(r.stdout, /Mode économe actif/);
    assert.notEqual(cli(dir, ['config', 'throttle', 'on', '--hours', '500']).code, 0);
    assert.equal(classifyCommand('node .ceng/runtime/cli.js config throttle on', ctx).class, 'autonomous');
  });
});

describe('contrôle des textes d\'interface', () => {
  const rules = (file: string, text: string) => checkCode(file, text, 10).map((f) => `${f.severity}:${f.rule}`);

  it('tiret cadratin affiché et erreur brute : signalés sans bloquer', () => {
    assert.ok(rules('src/Cart.tsx', '<p>Votre panier — 3 articles</p>').includes('warn:ui-em-dash'));
    assert.ok(rules('lib/cart.dart', "Text('Panier — vide')").includes('warn:ui-em-dash'));
    assert.ok(rules('src/Cart.tsx', '<p>{error.message}</p>').includes('warn:ui-raw-error'));
    assert.ok(rules('src/Cart.tsx', 'toast.error(err.message)').includes('warn:ui-raw-error'));
  });

  it('commentaires, code serveur et tests : rien', () => {
    assert.deepEqual(rules('src/Cart.tsx', '// panier — calcul du total'), []);
    assert.deepEqual(rules('src/server/cart.ts', "throw new Error('panier — vide')"), []);
    assert.deepEqual(rules('test/Cart.test.tsx', '<p>{error.message}</p>'), []);
  });
});
