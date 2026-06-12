import { app } from './app.js';

const port = Number.parseInt(process.env.PORT || '8787', 10);

app.listen(port, () => {
  console.log(`CBU Gold Assistant API listening on http://localhost:${port}`);
});
