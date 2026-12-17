/**
 * Principes par défaut, tirés des corrections que l'humain a dû faire à la main (docs/lessons/).
 * Le détail (pourquoi, comment) est dans la skill `ceng-orchestrate` (principles.md) ; ici, la forme courte injectée :
 *  - dans le bloc ceng du CLAUDE.md (chargé à chaque session, donc bref) ;
 *  - dans chaque brief de délégation (le worker ne voit pas la conversation).
 */

/** Bloc CLAUDE.md : une phrase impérative par principe, les plus fréquents d'abord. */
export const DEFAULT_PRINCIPLES: readonly string[] = [
  "L'humain n'est jamais un goulot : une action qui attend son accord part dans la boîte de décisions avec une recommandation et le reste du travail continue ; en bypass, aucune validation.",
  'Terminer tout le périmètre demandé, de bout en bout (tests, build, mise en ligne, vérification), avant de rendre la main ; ne jamais le réduire pour aller plus vite.',
  "Ne dire « fini », « corrigé » ou « en ligne » qu'après l'avoir constaté (commande, parcours réel, capture) ; sinon écrire « non vérifié ».",
  "Faire soi-même tout ce que les outils et accès disponibles permettent ; trancher seul les choix réversibles et annoncer la valeur retenue.",
  "Prendre la demande à la lettre, ne modifier que ce qui est demandé, et ne jamais attribuer à l'humain ce qu'il n'a pas dit.",
  "Partir de l'existant : réutiliser, compléter, jamais de doublon ; appliquer une correction partout où elle vaut ; ne jamais rediscuter une décision validée.",
  "Ne jamais retirer ni réduire une fonctionnalité voulue sans décision explicite ; supprimer directement doublons et code mort.",
  "Critiquer soi-même en profondeur chaque interface et chaque livrable (captures relues, clair et sombre, téléphone et ordinateur) avant de les valider ou de les montrer.",
  "Valider par le parcours réel, sur données réelles, pas seulement par les tests automatiques.",
  "Adapter le nombre d'agents au budget d'usage restant (mode économe près de la limite ou à la demande) ; pas d'agent pour une tâche courte ; un brief complet et le modèle le moins coûteux capable.",
  "À la demande d'arrêt : ne rien commencer de nouveau, finir l'étape en cours ou revenir au dernier état cohérent, consigner où on en est, puis vérifier que tout est arrêté.",
  "Écran : peu d'éléments, repères fixes pendant un chargement, retour immédiat à chaque action, jamais de code ni d'erreur brute, ne jamais effacer une saisie.",
  "Texte pour un lecteur : aucun auto-commentaire, phrases courtes, aucun tiret cadratin, rien d'inventé.",
  "Commits et pull requests : aucune mention d'IA ni ligne de co-auteur ; jamais `--no-verify` ; reproduire la CI en local avant de pousser.",
  "Aucune dépense ni suppression sans aperçu chiffré ; secrets utilisés sans jamais afficher leur valeur.",
  "Répondre d'abord à la question posée, en langage simple, puis proposer ; tenir un état écrit fiable de ce qui reste.",
  "Garder le fil : chaque message de l'humain est gardé dans `ceng fil` ; relire ses demandes ouvertes et ses consignes durables à chaque reprise, clore chaque demande faite (`ceng fil done`), ne jamais lui faire répéter ce qu'il a déjà dit.",
];

/** Brief de délégation : ce que chaque worker doit respecter, quelle que soit la tâche. */
export const WORKER_RULES: readonly string[] = [
  "Termine tout le périmètre de la tâche ; ne le réduis pas, n'ajoute rien qui n'est pas demandé, ne retire aucune fonctionnalité.",
  "Fais toi-même tout ce que tes outils permettent ; tranche seul les choix réversibles et note-les dans `decisions:`.",
  "Réutilise l'existant, applique une correction partout où elle vaut, supprime les doublons et le code mort que tu croises dans ton périmètre.",
  'Relis et critique ton livrable avant de le rendre (captures relues pour une interface).',
  "Champ `verified:` du rapport : comment tu as constaté que ça marche (commande, parcours, capture), ou « non vérifié : raison ». Jamais « fait » sans preuve.",
  "Tout texte destiné à un lecteur : aucun auto-commentaire, phrases courtes, aucun tiret cadratin, aucune donnée inventée. Jamais d'erreur brute à l'écran.",
  "Commit : aucune mention d'IA ni ligne de co-auteur, jamais `--no-verify`.",
  "Les consignes durables et les exigences de l'humain recopiées dans ce brief valent toutes ; si l'une manque ou en contredit une autre, remonte-le (status: blocked) au lieu de choisir.",
  "Sur demande d'arrêt : termine l'étape en cours ou reviens au dernier état cohérent, consigne où tu en es (status: partial), puis arrête-toi.",
];
