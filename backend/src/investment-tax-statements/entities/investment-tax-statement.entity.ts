import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from "typeorm";
import { User } from "../../users/entities/user.entity";
import { Account } from "../../accounts/entities/account.entity";
import { Security } from "../../securities/entities/security.entity";
import { InvestmentTransaction } from "../../securities/entities/investment-transaction.entity";

const amount = {
  to: (value: number | null): number | null => value,
  from: (value: string | null): number => (value === null ? 0 : Number(value)),
};

function amountColumn(name: string) {
  return Column({
    type: "decimal",
    precision: 24,
    scale: 8,
    name,
    default: 0,
    transformer: amount,
  });
}

/**
 * One holding's end-of-financial-year tax statement
 * (docs/specs/investment-tax-statements.md): an annual dividend statement or
 * an AMIT member annual statement, for one security in one investment account
 * (HIN) in one financial year. Amounts are in the account's currency. The
 * unique key is declared here as well as in SQL because the integration suite
 * builds tables from the decorators alone.
 */
@Entity("investment_tax_statements")
@Unique("uq_investment_tax_statements_holding_year", [
  "userId",
  "accountId",
  "securityId",
  "financialYear",
])
export class InvestmentTaxStatement {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "uuid", name: "account_id" })
  accountId: string;

  @ManyToOne(() => Account, { onDelete: "CASCADE" })
  @JoinColumn({ name: "account_id" })
  account?: Account;

  @Column({ type: "uuid", name: "security_id" })
  securityId: string;

  @ManyToOne(() => Security, { onDelete: "CASCADE" })
  @JoinColumn({ name: "security_id" })
  security?: Security;

  /**
   * The COST_BASE_ADJUSTMENT investment transaction this statement owns, null
   * when its AMIT figures net to zero (docs/specs/amit-cost-base-adjustment.md).
   */
  @Column({ type: "uuid", name: "adjustment_transaction_id", nullable: true })
  adjustmentTransactionId: string | null;

  @ManyToOne(() => InvestmentTransaction, { onDelete: "SET NULL" })
  @JoinColumn({ name: "adjustment_transaction_id" })
  adjustmentTransaction?: InvestmentTransaction | null;

  /** Named by the calendar year it ends in (FY2026 ends in 2026). */
  @Column({ type: "int", name: "financial_year" })
  financialYear: number;

  /**
   * A company's dividend statement: its figures go to item 11 of the return
   * (11S, 11T, 11U, 11V), not item 13.
   */
  @Column({ type: "boolean", name: "company_dividend", default: false })
  companyDividend: boolean;

  /** 13U */
  @amountColumn("non_primary_production_income")
  nonPrimaryProductionIncome: number;

  /** 13C */
  @amountColumn("franked_distributions")
  frankedDistributions: number;

  /** 13Q */
  @amountColumn("franking_credits")
  frankingCredits: number;

  /** 13R */
  @amountColumn("tfn_amounts_withheld")
  tfnAmountsWithheld: number;

  /** 18A */
  @amountColumn("net_capital_gain")
  netCapitalGain: number;

  /** 18H */
  @amountColumn("total_capital_gains")
  totalCapitalGains: number;

  /** 20E */
  @amountColumn("assessable_foreign_income")
  assessableForeignIncome: number;

  /** 20M */
  @amountColumn("other_net_foreign_income")
  otherNetForeignIncome: number;

  /** 20O */
  @amountColumn("foreign_income_tax_offset")
  foreignIncomeTaxOffset: number;

  /** AMIT cost base net amount, shortfall (increases the cost base). */
  @amountColumn("amit_cost_base_increase")
  amitCostBaseIncrease: number;

  /** AMIT cost base net amount, excess (decreases the cost base). */
  @amountColumn("amit_cost_base_decrease")
  amitCostBaseDecrease: number;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
