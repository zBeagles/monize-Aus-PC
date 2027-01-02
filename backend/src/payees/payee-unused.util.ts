import { EntityManager, In } from "typeorm";
import { Payee } from "./entities/payee.entity";
import { PayeeAlias } from "./entities/payee-alias.entity";
import { countPayeeUsage } from "./payee-references";

/**
 * Delete those of `payeeIds` that nothing uses: no transaction, scheduled bill,
 * rule, report or other reference (`countPayeeUsage`, the list's count and the
 * single delete's refusal) and no alias of their own. The rest are left as they
 * are. Runs in the caller's transaction; the rows are locked before counting so
 * a reference committed while this waits is seen.
 */
export async function deleteUnusedPayees(
  m: EntityManager,
  userId: string,
  payeeIds: string[],
): Promise<Payee[]> {
  if (payeeIds.length === 0) return [];
  const repo = m.getRepository(Payee);
  const locked = await repo.find({
    where: { id: In(payeeIds), userId },
    lock: { mode: "pessimistic_write" },
  });
  if (locked.length === 0) return [];

  const aliases = await m.getRepository(PayeeAlias).find({
    where: { payeeId: In(locked.map((p) => p.id)), userId },
  });
  const aliased = new Set(aliases.map((a) => a.payeeId));
  const usage = await countPayeeUsage(m, userId);
  const unused = locked.filter((p) => !aliased.has(p.id) && !usage.get(p.id));
  if (unused.length === 0) return [];

  // `remove` clears the id on the entities it is given, so keep copies.
  const deleted = unused.map((p) => ({ ...p }));
  await repo.remove(unused);
  return deleted;
}
