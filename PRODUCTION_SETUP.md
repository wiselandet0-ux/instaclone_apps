# Instaclone — préparation production

## Prérequis

Installez Node.js et provisionnez une instance PostgreSQL 15+ gérée (Render PostgreSQL, Neon, Supabase ou équivalent). Créez une base et placez sa chaîne de connexion dans `DATABASE_URL`; elle ne doit jamais être exposée au navigateur.

## Configuration

Copiez `.env.example` vers un fichier `.env` local, hors Git. Générez le secret JWT avec une source cryptographiquement sûre, par exemple `openssl rand -base64 48`, puis définissez `JWT_SECRET`. Renseignez `ALLOWED_ORIGINS` avec les seuls domaines frontend HTTPS autorisés.

`PAYMENT_PROVIDER`, `PAYMENT_SECRET` et `PAYMENT_WEBHOOK_SECRET` restent vides tant qu’un prestataire de paiement n’a pas été choisi. Ces valeurs sont exclusivement serveur. Les identifiants OAuth suivent la même règle : seuls les client IDs publics peuvent être utilisés côté navigateur ; les secrets ne quittent jamais le serveur.

## Migrations et données de développement

Installez la dépendance serveur PostgreSQL avant les migrations : `npm install pg`. Puis exécutez :

```bash
npm run db:migrate
```

Les migrations sont idempotentes via `schema_migrations`. N’exécutez pas de seed demo en production. Le Mode Mock doit rester désactivé avec `MOCK_MODE=false`.

## Lancement et vérifications

```bash
npm test
npm run build
NODE_ENV=production npm run backend
```

La build statique est placée dans `dist/`. Pour la version actuelle, déployez l’API Node et le frontend derrière le même domaine ou configurez `ALLOWED_ORIGINS` précisément. Activez HTTPS au niveau de l’hébergeur.

## Paiements et webhooks

L’application ne traite aucun paiement réel aujourd’hui. Avant l’activation, implémentez le provider choisi derrière `PaymentProvider`, créez les intentions côté serveur et vérifiez chaque webhook avec `PAYMENT_WEBHOOK_SECRET`. Le navigateur ne doit jamais confirmer seul une transaction.

## Déploiement conseillé

Un service Node avec PostgreSQL managé est le déploiement le plus simple pour cette architecture. Configurez les variables d’environnement dans le tableau de bord du fournisseur, appliquez les migrations une fois par environnement, puis effectuez un smoke test login, API, paiement sandbox et webhook.
