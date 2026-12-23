import { roundMoney } from "../common/round.util";
import { DEFAULT_SAFE_WITHDRAWAL_RATE } from "./fire-defaults";
import { FireInputs, FireWithdrawalRule } from "./fire-types";

/**
 * What the safe withdrawal rate says is needed to stop work: yearly spending
 * divided by the rate (docs/specs/fire-projection.md, section 11). Shown to
 * compare with the plan; no other figure is worked out from it.
 */
export function withdrawalRule(inputs: FireInputs): FireWithdrawalRule {
  const rate = inputs.safeWithdrawalRate ?? DEFAULT_SAFE_WITHDRAWAL_RATE;
  return { rate, amount: roundMoney(inputs.annualExpenses / rate) };
}
