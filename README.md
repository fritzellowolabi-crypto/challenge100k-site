# Dashboard Challenge 100K

Backend + dashboard pour suivre la progression des 50 participants et calculer le classement automatiquement.

## Ce que contient le projet

- `server.js` — API + base de données SQLite (fichier `data.db`, créé automatiquement)
- `public/admin.html` — espace admin (protégé par mot de passe) : ajouter des participants, cocher leurs actions, ajouter des bonus
- `public/classement.html` — classement public, actualisé toutes les 10 secondes
- `public/mon-espace.html` — chaque élève entre son code à 4 chiffres pour voir sa progression

## Déployer sur Render (comme rapport-app)

1. Pousse ce dossier sur un nouveau repo GitHub.
2. Sur Render : **New > Web Service**, connecte le repo.
3. Configuration :
   - **Build command** : `npm install`
   - **Start command** : `npm start`
4. Dans **Environment**, ajoute une variable :
   - `ADMIN_PASSWORD` = ton propre mot de passe (remplace absolument la valeur par défaut du code avant de lancer le challenge)
5. Important : sur le plan gratuit de Render, le disque n'est pas garanti persistant entre redéploiements. Pour un challenge de 7 jours ce n'est pas un problème (tu ne redéploies pas pendant), mais si tu comptes réutiliser ce dashboard sur plusieurs saisons, ajoute un **disque persistant** (Render > Disks) monté par exemple sur `/opt/render/project/src` pour que `data.db` survive aux redéploiements.

## Utilisation pendant le challenge

1. Va sur `tonsite.onrender.com/admin.html`, connecte-toi avec ton mot de passe.
2. Ajoute chaque participant (nom + téléphone). Le système génère un code à 4 chiffres — envoie ce code à la personne par WhatsApp, c'est sa clé pour voir sa progression sur `mon-espace.html`.
3. Chaque jour, coche les actions accomplies par chaque participant. Les points s'additionnent automatiquement selon le barème.
4. Utilise le champ "+ Bonus" pour les points de qualité, d'originalité ou de régularité que tu juges toi-même.
5. Partage le lien `tonsite.onrender.com/classement.html` dans le groupe — c'est la vue publique que tout le monde peut suivre en direct.

## Sécurité

Le mot de passe admin protège uniquement l'accès à `admin.html` et ses routes API. Ne partage jamais ce mot de passe dans le groupe. Les pages `classement.html` et `mon-espace.html` sont publiques par design (c'est le but).
