# Polupoker

No-limit Texas hold'em with friends in the browser, 2–8 players. One person hosts, everyone else just opens a link on a
computer or phone. The interface is in Russian.

- Webcams right at the players' seats
- Custom avatars, GIFs included
- Bots to fill empty seats
- Poly-chan, a dealer who comments on the game and takes bribes to whisper an opponent's card
- Red or Black: the winner can gamble the whole pot on a joker
- Loans, chip gifts, YouTube music for the table and end-of-night awards

## Play

You need Windows and [Docker Desktop](https://www.docker.com/products/docker-desktop/).

Run `start.cmd`. It builds the game, opens a free Cloudflare tunnel and copies the link for your friends to the clipboard.
The link changes every time the tunnel restarts. To stop the game, run `docker compose down`.

Tables are kept in memory, so a restart clears them.

## Development

You need Node.js 22.

```
npm install
npm run dev
```

Then open http://localhost:5173.

Built with TypeScript, Express, Socket.IO, React and Vite. The game logic is in `src/server/room.ts`, the table screen in
`src/client/Table.tsx`. Pictures from `pfp` appear in the lobby for everyone.

## Credits

Joker artwork from [SVG-cards](https://github.com/htdebeer/SVG-cards) by David Bellot and Huub de Beer, LGPL-2.1.
The license text is in `src/client/art`.

Face detection for the big-win lasers uses [MediaPipe](https://github.com/google-ai-edge/mediapipe) and its BlazeFace model
by Google, Apache-2.0. It runs in the player's browser.
