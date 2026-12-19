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

/**
 * A person in the owner's household (docs/specs/household-members.md), for
 * example one half of a couple. An account belongs to at most one member
 * (`accounts.household_member_id`); the superannuation and tax pages split
 * their figures by it. Declared unique here as well as in SQL because the
 * integration suite builds tables from the decorators alone.
 */
@Entity("household_members")
@Unique("uq_household_members_user_name", ["userId", "name"])
export class HouseholdMember {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "varchar", length: 80 })
  name: string;

  /** Display order; lists are read `sort_order, name`. */
  @Column({ type: "int", name: "sort_order", default: 0 })
  sortOrder: number;

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
