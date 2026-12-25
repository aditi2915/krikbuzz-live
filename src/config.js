import crypto from 'node:crypto';

const env = process.env;
if (env.NODE_ENV === 'production') {
  for (const key of ['DATABASE_URL', 'JWT_SECRET']) {
    if (!env[key]) throw new Error(`${key} must be set in production`);
  }
}

// Any OpenAI-compatible API works (Gemini, Groq, OpenRouter). A second one is used if the first fails.
const provider = (p) => env[`${p}_API_KEY`] && {
  apiKey: env[`${p}_API_KEY`], baseUrl: env[`${p}_BASE_URL`], model: env[`${p}_MODEL`],
};

export const config = {
  port: Number(env.PORT || 3000),
  databaseUrl: env.DATABASE_URL,
  redisUrl: env.REDIS_URL,
  jwtSecret: env.JWT_SECRET || crypto.randomBytes(32).toString('hex'),
  adminEmail: env.ADMIN_EMAIL?.toLowerCase(),
  adminPassword: env.ADMIN_PASSWORD,
  runSimulator: env.SIMULATOR !== 'off',
  tickMs: Number(env.TICK_MS || 2500),                     // the rule is at least one ball every 3s
  commentaryEveryMs: Number(env.COMMENTARY_EVERY_MS || 15000),
  commentaryDailyCap: Number(env.COMMENTARY_DAILY_CAP || 300), // keeps quota free for Ask and moderation
  providers: [provider('LLM'), provider('LLM2')].filter(Boolean),
};
