import pkg from 'pg';
const { Client } = pkg;
const c = new Client({ connectionString: process.env.DATABASE_URL });
c.connect()
  .then(() => c.query('ALTER TABLE dealers ADD COLUMN IF NOT EXISTS cta_slide_index integer NOT NULL DEFAULT 0'))
  .then(() => { console.log('ok'); c.end(); })
  .catch(e => { console.error(e.message); c.end(); process.exit(1); });
