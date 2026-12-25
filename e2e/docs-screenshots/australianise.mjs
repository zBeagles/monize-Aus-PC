// The showcase data is Canadian (the built-in demo seed); this fork's pictures
// are Australian. Run once, after the `seed` project and before the pictures:
// prints SQL that renames the made-up names and moves CAD to AUD.
//
//   node docs-screenshots/australianise.mjs | psql "$DATABASE_URL"
import { readFileSync } from "node:fs";

const names = JSON.parse(
  readFileSync(new URL("./australian-names.json", import.meta.url), "utf8"),
);
const quote = (text) => `'${text.replaceAll("'", "''")}'`;
// Whole words only, so "Metro" leaves "Metropolitan" alone.
const pattern = (text) =>
  `\\m${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\M`;

const replaced = names.reduce(
  (expr, [from, to]) =>
    `regexp_replace(${expr}, ${quote(pattern(from))}, ${quote(to)}, 'g')`,
  "value",
);

process.stdout.write(`
BEGIN;
CREATE FUNCTION pg_temp.au(value text) RETURNS text LANGUAGE sql AS
  $fn$ SELECT ${replaced} $fn$;
SET LOCAL session_replication_role = replica;
DO $do$
DECLARE c record;
BEGIN
  FOR c IN
    SELECT col.table_name, col.column_name, col.data_type
    FROM information_schema.columns col
    JOIN information_schema.tables t USING (table_schema, table_name)
    WHERE col.table_schema = 'public' AND t.table_type = 'BASE TABLE'
      AND col.data_type IN ('text', 'character varying', 'character', 'jsonb')
      AND col.table_name NOT IN ('users', 'schema_migrations', 'currencies')
      AND col.column_name NOT LIKE '%hash%'
  LOOP
    EXECUTE format(
      'UPDATE %I SET %I = pg_temp.au(%I::text)::%s WHERE %I::text IS DISTINCT FROM pg_temp.au(%I::text)',
      c.table_name, c.column_name, c.column_name,
      CASE c.data_type WHEN 'jsonb' THEN 'jsonb' ELSE 'text' END,
      c.column_name, c.column_name);
  END LOOP;
END $do$;
UPDATE currencies SET is_active = (code <> 'CAD') WHERE code IN ('USD', 'AUD', 'CAD');
-- The demo seed stores no USD rate and the rate providers may be unreachable.
INSERT INTO exchange_rates (from_currency, to_currency, rate, rate_date, source)
  SELECT 'USD', 'AUD', round((1.52 + 0.02 * sin(n / 40.0))::numeric, 6), current_date - n, 'manual'
  FROM generate_series(0, 1500) n
  ON CONFLICT DO NOTHING;
UPDATE currencies SET quote_symbol = 'BTC-AUD' WHERE code = 'BTC';
UPDATE categories SET name = 'Medicare Surcharge' WHERE name = 'EI';
UPDATE user_preferences
  SET date_format = 'DD/MM/YYYY', number_format = 'en-AU', timezone = 'Australia/Adelaide';
COMMIT;
`);
