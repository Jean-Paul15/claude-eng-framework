import { APPROVAL_SUMMARY } from '../domain/guardrails.js';
import type { EffectivePolicy, Stage } from '../domain/types.js';
import type { ProjectProfile } from '../discovery/profile.js';
import { CLI_INVOCATION } from '../brain/paths.js';
import { DEFAULT_PRINCIPLES } from '../domain/principles.js';

export const BEGIN = '<!-- ceng:begin (généré par claude-eng-framework — modifié par `ceng init/upgrade`) -->';
export const END = '<!-- ceng:end -->';

/** Bloc court injecté dans CLAUDE.md : des pointeurs, pas un manuel (CLAUDE.md est chargé à chaque session). */
export function renderBlock(profile: ProjectProfile, policy: EffectivePolicy, codeGraph = false, stage: Stage = 'production', bypass = false): string {
  const cmds = Object.entries(profile.commands)
    .filter(([k, v]) => v && ['build', 'typecheck', 'lint', 'unit', 'e2e'].includes(k))
    .map(([k, v]) => `${k}: \`${v}\``)
    .join(' · ');
  return [
    BEGIN,
    '## Framework d\'ingénierie (ceng)',
    '',
    `Ce dépôt est piloté par claude-eng-framework. Mémoire persistante : \`.ceng/brain/INDEX.md\` (lire d'abord, charger le reste à la demande).`,
    `Toute session reprend via le protocole de la skill \`ceng-orchestrate\` ; état machine via \`${CLI_INVOCATION} <commande>\` (jamais en éditant tasks.json/state.json à la main).`,
    '',
    `- Profil : ${profile.projectTypes.join(', ')} · ${profile.primaryLanguage ?? '?'} · ${profile.frameworks.slice(0, 6).join(', ') || 'sans framework'} · risque **${policy.riskLevel}**${policy.criticalDomains.length ? ` (critique : ${policy.criticalDomains.join(', ')})` : ''}`,
    `- Politique : budget ${policy.budget} · autonomie ${policy.autonomy} · parallélisme ${policy.parallelism} · orchestrateur ${policy.orchestratorModel}`,
    `- Commandes : ${cmds || 'voir .ceng/config.json'}`,
    ...(codeGraph || profile.codeGraph
      ? [`- Graphe de code : \`${profile.codeGraph?.path ?? 'graphify-out'}/\` (mis à jour automatiquement) — questions de structure (dépendances croisées, qui appelle X) → \`graphify query "…"\` d'abord ; grep/lecture ciblée pour le reste.`]
      : []),
    '- Déléguer : `route <tâche>` donne agent, modèle, effort, revue, gates. Les workers écrivent `.ceng/brain/reports/<tâche>.md` et renvoient un résumé court.',
    '- Terminé = gates requises vertes (`gate run <tâche>`) puis `task done`. Avant une modification risquée : `checkpoint`.',
    '- Légal & gouvernance : licences des dépendances, données personnelles, décisions tracées (ADR) — skill `legal-governance`.',
    `- Nouvelle machine / clone : rien à installer pour la CLI (\`.ceng/runtime/\` versionné) ; \`${CLI_INVOCATION} doctor\` ; graphe de code absent → \`${CLI_INVOCATION} graph install\` (accord humain) puis \`graph build\` ; mise à jour : \`npx -y github:Jean-Paul15/claude-eng-framework upgrade\`.`,
    '',
    '### Principes par défaut (tirés des corrections humaines ; détail : skill `ceng-orchestrate`, `principles.md`)',
    ...DEFAULT_PRINCIPLES.map((p) => `- ${p}`),
    '',
    ...(bypass
      ? [
          "**BYPASS TOTAL** (décision de l'humain) — aucune validation ni refus : suppressions, push, déploiements, migrations, infrastructure, fichiers `.env` et garde-fous compris. Agis sans demander d'autorisation (seules restent deux règles d'hygiène que tu corriges seul : aucune mention d'IA dans un commit ou une pull request, jamais `--no-verify`). Secrets : les utiliser sans afficher leurs valeurs ; les lire si la tâche l'exige, jamais les recopier (rapport, log, commit). Tout est journalisé ; instantané avant suppression ou reset (`rollback`).",
          `Retour aux garde-fous : \`${CLI_INVOCATION} bypass off\`.`,
          '',
        ]
      : stage === 'prototype'
      ? [
          '**Stade : prototype** (aucun utilisateur réel) — migrations, déploiements, suppressions, push et fichiers de garde-fous du projet passent SANS validation (journalisés ; instantané avant suppression ou reset : `rollback`). Restent soumis à l\'humain : secrets, suppression hors du dépôt, push forcé sur une branche protégée d\'un dépôt partagé, publication, infrastructure.',
          `Passage en production : \`${CLI_INVOCATION} config stage production\` (validation humaine).`,
          '',
        ]
      : ['**Approbation humaine obligatoire** (quelle que soit l\'autonomie) :', ...APPROVAL_SUMMARY.map((s) => `- ${s}`)]),
    END,
  ].join('\n');
}

export function upsertBlock(existing: string | undefined, block: string): string {
  if (!existing || !existing.trim()) return `${block}\n`;
  const start = existing.indexOf(BEGIN.slice(0, 16));
  const end = existing.indexOf(END);
  if (start !== -1 && end !== -1 && end > start) {
    return `${existing.slice(0, start)}${block}${existing.slice(end + END.length)}`;
  }
  return `${existing.replace(/\s*$/, '')}\n\n${block}\n`;
}

export function removeBlock(existing: string): string {
  const start = existing.indexOf(BEGIN.slice(0, 16));
  const end = existing.indexOf(END);
  if (start === -1 || end === -1) return existing;
  return `${existing.slice(0, start).replace(/\s*$/, '')}\n${existing.slice(end + END.length).replace(/^\s*/, '')}`.trim() + '\n';
}
