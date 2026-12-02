# Meow Box

Cat-meme blind box app: sign up and log in, open blind boxes, keep a collection, and buy/sell cats on a marketplace.

    npm install
    npm start

Open http://localhost:4000 (set the `PORT` environment variable to change it). Requires Node 22.5+ (uses the built-in `node:sqlite`). Data lives in `blindbox.db`.

- New accounts get 200 coins; a box costs 50; a daily bonus gives +50.
- Rarities: common 60%, uncommon 25%, rare 12%, legendary 3%.
- Cat art is generated as SVG by the server (`/art/:id.svg`), so there are no image files.
- Marketplace CRUD: list a cat (create), browse (read), change the price (update), remove or buy (delete).
