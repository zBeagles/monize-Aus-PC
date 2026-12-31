import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from "typeorm";
import { User } from "../users/entities/user.entity";
import type {
  BillSuggestion,
  RuleSuggestion,
  SuggestionKind,
} from "./suggestions.types";

/** A suggestion the user turned down, kept (with what it said) for three years. */
@Entity("suggestion_dismissals")
@Unique("uq_suggestion_dismissals_user_signature", ["userId", "signature"])
@Check("ck_suggestion_dismissals_kind", "kind IN ('bill', 'rule')")
export class SuggestionDismissal {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "varchar", length: 10 })
  kind: SuggestionKind;

  /** The suggestion's `key`. */
  @Column({ type: "varchar", length: 500 })
  signature: string;

  @Column({ type: "jsonb" })
  snapshot: BillSuggestion | RuleSuggestion;

  @CreateDateColumn({ name: "dismissed_at", type: "timestamptz" })
  dismissedAt: Date;

  @Column({ type: "timestamptz", name: "expires_at" })
  expiresAt: Date;
}
