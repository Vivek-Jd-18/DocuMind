import { getEnv } from './config/env.js';
import { createApp } from './app.js';

const env = getEnv();
const app = createApp(env.FRONTEND_URL);

app.listen(env.PORT, () => {
  console.log(`ViralLens backend listening on http://localhost:${env.PORT}`);
});
