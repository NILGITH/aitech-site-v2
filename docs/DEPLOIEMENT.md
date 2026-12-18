# Déploiement et exploitation

Ce document décrit comment installer la plateforme **sur un autre environnement** (serveur VPS de l'entreprise, autre compte Vercel, autre projet Supabase). L'adresse `aitech-site-v2-rho.vercel.app` n'est que l'environnement de **développement** : rien dans le code ne dépend d'elle.

## 1. Ce qu'il faut préparer

| Élément | Détail |
|---|---|
| Base de données | Un projet **Supabase** dédié (production), distinct du projet de développement. |
| Serveur web | Node.js 22 (VPS) **ou** un compte Vercel. |
| Nom de domaine | Pointé vers le serveur (HTTPS obligatoire : l'en-tête HSTS est actif). |
| Messagerie | Application Microsoft 365 (Entra ID) pour les courriers et le CRM, si utilisés. |

## 2. Base de données (Supabase)

1. Créer le projet Supabase (région proche des utilisateurs).
2. Activer les extensions `pg_cron` et `pg_net` (Database → Extensions).
3. Appliquer **dans l'ordre** tous les fichiers de `supabase/migrations/` (`0001` … dernière). Avec la CLI : `supabase link --project-ref <ref>` puis `supabase db push`. Les migrations `0064` (rattrapage de l'état réel) et `0065` (durcissement) sont indispensables.
4. Renseigner l'adresse publique du site, utilisée par les tâches automatiques de la base :
   ```sql
   insert into site_settings (key, value) values ('app_url', '"https://www.votre-domaine.ci"')
   on conflict (key) do update set value = excluded.value;
   ```
5. Supabase → Authentication :
   - **Protection contre les mots de passe compromis** (« Leaked password protection ») : à activer (ce réglage ne peut pas être posé par SQL).
   - URL du site et URL de redirection : l'adresse publique ci-dessus.
   - Longueur minimale de mot de passe : 10 ou plus ; activer la confirmation d'e-mail.
6. Créer le premier administrateur (Authentication → Users), puis lui donner le profil administrateur depuis la table des membres (voir README).

Vérifier ensuite : la page `/api/health` doit répondre `{"ok":true,...}`.

## 3. Variables d'environnement

Voir `.env.example`. Obligatoires : `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `NEXT_PUBLIC_SITE_URL`, `CRON_SECRET`, `PAYMENT_ENCRYPTION_KEY`.

- `NEXT_PUBLIC_*` sont **figées au moment du build** : toute modification demande de reconstruire.
- `PAYMENT_ENCRYPTION_KEY` chiffre les clés Kkiapay enregistrées en base. La perdre ou la changer oblige à ressaisir ces clés.
- Aucune clé de service Supabase n'est nécessaire : l'application n'utilise que la clé publique et la session de l'utilisateur.

## 4. Option A — VPS avec Docker

```bash
git clone https://github.com/NILGITH/aitech-site-v2.git && cd aitech-site-v2
cp .env.example .env        # puis remplir les valeurs
docker build -t aitech-site \
  --build-arg NEXT_PUBLIC_SUPABASE_URL=... \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=... \
  --build-arg NEXT_PUBLIC_SITE_URL=https://www.votre-domaine.ci .
docker run -d --name aitech-site --env-file .env -p 127.0.0.1:3000:3000 --restart unless-stopped aitech-site
```

Mise à jour : `git pull`, reconstruire l'image, `docker rm -f aitech-site`, relancer.

## 5. Option B — VPS sans Docker (Node + PM2)

```bash
npm ci && npm run build
npm i -g pm2 && pm2 start npm --name aitech-site -- start -- -p 3000
pm2 save && pm2 startup
```

Les variables doivent être présentes dans l'environnement au `build` **et** au `start`.

## 6. Reverse proxy HTTPS (nginx)

```nginx
server {
  server_name www.votre-domaine.ci;
  client_max_body_size 8m;               # envoi de pièces jointes
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_read_timeout 120s;
  }
}
```
Certificat : `certbot --nginx -d www.votre-domaine.ci`. L'en-tête `X-Forwarded-For` est indispensable : la limite de débit par adresse IP s'en sert.

## 7. Tâches planifiées (remplacent `vercel.json`)

Sur Vercel, `vercel.json` déclenche seul les tâches. Sur un VPS, ajouter dans `crontab -e` (heure du serveur en UTC = Abidjan) :

```cron
0 8 * * *      curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://www.votre-domaine.ci/api/cron/rappels  >/dev/null
30 16 * * 1-5  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://www.votre-domaine.ci/api/cron/taches   >/dev/null
```
(définir `CRON_SECRET=...` en tête du crontab, même valeur que dans `.env`).

Les automatismes de la base (affectation, tâches récurrentes, abonnements) tournent dans Supabase via `pg_cron` ; ils appellent `/api/infra/flush` sur l'adresse `app_url` définie à l'étape 2.4.

## 8. Supervision

- **Santé** : surveiller `GET /api/health` (200 = base joignable, 503 sinon) avec UptimeRobot, Better Stack ou un `curl` en cron.
- **Erreurs** : chaque erreur serveur est écrite en une ligne JSON dans les journaux (`docker logs aitech-site`). Si `ERROR_WEBHOOK_URL` est défini, elle est aussi envoyée (anti-répétition 5 min).
- **Sauvegardes** : activer les sauvegardes quotidiennes Supabase (plan Pro) ou programmer `pg_dump`.

## 9. Qualité (CI)

`.github/workflows/ci.yml` exécute à chaque envoi : types, ESLint, tests unitaires, build, **rejeu complet des migrations sur un PostgreSQL vierge + tests de sécurité SQL** (`supabase/tests/`) et `npm audit`. En local : `npm run check`, et `PGUSER=postgres ./supabase/tests/replay.sh` pour la base.

## 10. Limites connues

- La limite de débit par IP est en mémoire : avec plusieurs instances, chacune compte séparément (les formulaires ont en plus une limite par e-mail en base).
- Les alertes `npm audit` du SDK `kkiapay` (outils de build `serialize-javascript` / `terser`) sont neutralisées par la section `overrides` de `package.json` ; à revérifier à chaque mise à jour du SDK.
