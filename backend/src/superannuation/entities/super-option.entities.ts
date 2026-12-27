import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm";
import { Security } from "../../securities/entities/security.entity";
import { Transaction } from "../../transactions/entities/transaction.entity";
import { User } from "../../users/entities/user.entity";
import { SuperannuationFund } from "./superannuation-fund.entity";

/**
 * Investment options held at a stated balance
 * (docs/specs/super-fund-options.md section 1). Unique keys are declared here
 * as well as in SQL because the integration suite builds tables from the
 * decorators alone.
 */

export const SUPER_OPTION_KINDS = ["shared", "value"] as const;
export type SuperOptionKind = (typeof SUPER_OPTION_KINDS)[number];

@Entity("super_fund_options")
@Unique("uq_super_fund_options_security", ["securityId"])
@Unique("uq_super_fund_options_position", ["fundId", "position"])
export class SuperFundOption {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "uuid", name: "fund_id" })
  fundId: string;

  @ManyToOne(() => SuperannuationFund, { onDelete: "CASCADE" })
  @JoinColumn({ name: "fund_id" })
  fund?: SuperannuationFund;

  @Column({ type: "uuid", name: "security_id" })
  securityId: string;

  @ManyToOne(() => Security, { onDelete: "CASCADE" })
  @JoinColumn({ name: "security_id" })
  security?: Security;

  @Column({ type: "int" })
  position: number;

  @Column({ type: "varchar", length: 10, default: "shared" })
  kind: SuperOptionKind;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt: Date;
}

@Entity("super_option_splits")
@Unique("uq_super_option_splits", ["fundId", "effectiveDate", "optionId"])
export class SuperOptionSplitRow {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "uuid", name: "fund_id" })
  fundId: string;

  @ManyToOne(() => SuperannuationFund, { onDelete: "CASCADE" })
  @JoinColumn({ name: "fund_id" })
  fund?: SuperannuationFund;

  @Column({ type: "date", name: "effective_date" })
  effectiveDate: string;

  @Column({ type: "uuid", name: "option_id" })
  optionId: string;

  @ManyToOne(() => SuperFundOption, { onDelete: "CASCADE" })
  @JoinColumn({ name: "option_id" })
  option?: SuperFundOption;

  @Column({ type: "decimal", precision: 5, scale: 2 })
  percent: number;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt: Date;
}

@Entity("super_option_rows")
@Unique("uq_super_option_rows_transaction", ["transactionId"])
export class SuperOptionRow {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "uuid", name: "transaction_id" })
  transactionId: string;

  @ManyToOne(() => Transaction, { onDelete: "CASCADE" })
  @JoinColumn({ name: "transaction_id" })
  transaction?: Transaction;

  @Column({ type: "uuid", name: "option_id" })
  optionId: string;

  @ManyToOne(() => SuperFundOption, { onDelete: "CASCADE" })
  @JoinColumn({ name: "option_id" })
  option?: SuperFundOption;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt: Date;
}

@Entity("super_option_switches")
@Unique("uq_super_option_switches_order", ["fundId", "switchDate", "sequence"])
export class SuperOptionSwitchRow {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "uuid", name: "fund_id" })
  fundId: string;

  @ManyToOne(() => SuperannuationFund, { onDelete: "CASCADE" })
  @JoinColumn({ name: "fund_id" })
  fund?: SuperannuationFund;

  @Column({ type: "date", name: "switch_date" })
  switchDate: string;

  @Column({ type: "int" })
  sequence: number;

  @Column({ type: "uuid", name: "from_option_id" })
  fromOptionId: string;

  @ManyToOne(() => SuperFundOption, { onDelete: "CASCADE" })
  @JoinColumn({ name: "from_option_id" })
  fromOption?: SuperFundOption;

  @Column({ type: "uuid", name: "to_option_id" })
  toOptionId: string;

  @ManyToOne(() => SuperFundOption, { onDelete: "CASCADE" })
  @JoinColumn({ name: "to_option_id" })
  toOption?: SuperFundOption;

  @Column({ type: "decimal", precision: 24, scale: 8 })
  amount: number;

  @CreateDateColumn({ type: "timestamptz", name: "created_at" })
  createdAt: Date;
}
