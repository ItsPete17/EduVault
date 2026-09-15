import { Client } from 'pg';
import { Configuration } from '../src/config/settings';
import { isolated, registered, login } from './support/context';

test('ORM timestamps represent the same instants to an independent PostgreSQL client', () => isolated(async context => {
  const before = Date.now();
  const id = await registered(context);
  await login(context);
  const client = new Client({ connectionString: context.app.get(Configuration).value.databaseUrl });
  await client.connect();
  try {
    // The independent client retains the server's own timezone. This catches
    // apparent ORM round trips that conceal shifted persisted security dates.
    const result = await client.query<{ created_at: Date; email_verified_at: Date }>('SELECT created_at,email_verified_at FROM users WHERE id=$1', [id]);
    for (const value of Object.values(result.rows[0]!)) {
      expect(value.getTime()).toBeGreaterThanOrEqual(before - 1000);
      expect(value.getTime()).toBeLessThanOrEqual(Date.now() + 1000);
    }
    const sessions = await client.query<{ created_at: Date; expires_at: Date }>('SELECT created_at,expires_at FROM user_sessions WHERE user_id=$1', [id]);
    expect(sessions.rows[0]!.created_at.getTime()).toBeGreaterThanOrEqual(before - 1000);
    const rawExpiry = sessions.rows[0]!.expires_at.getTime();
    expect(rawExpiry).toBeGreaterThan(Date.now() + 7*3600000);
    const orm = await context.database.user_sessions.findFirstOrThrow({ where: { user_id: id } });
    expect(orm.expires_at.getTime()).toBe(rawExpiry);
    const zone = await context.database.$queryRaw<{ timezone: string }[]>`SELECT current_setting('TimeZone') AS timezone`;
    expect(zone[0]!.timezone).toBe('UTC');
  } finally { await client.end(); }
}));
