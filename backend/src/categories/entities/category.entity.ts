import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  OneToMany,
  JoinColumn,
} from "typeorm";
import { User } from "../../users/entities/user.entity";
import { HouseholdMember } from "../../household-members/entities/household-member.entity";
import { CategoryType } from "../category-type.util";

@Entity("categories")
export class Category {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "uuid", name: "parent_id", nullable: true })
  parentId: string | null;

  @ManyToOne(() => Category, (category) => category.children, {
    nullable: true,
  })
  @JoinColumn({ name: "parent_id" })
  parent: Category | null;

  @OneToMany(() => Category, (category) => category.parent)
  children: Category[];

  @Column({ type: "varchar", length: 255 })
  name: string;

  @Column({ type: "text", nullable: true })
  description: string | null;

  @Column({ type: "varchar", length: 50, nullable: true })
  icon: string | null;

  @Column({ type: "varchar", length: 7, nullable: true })
  color: string | null;

  /**
   * The category's type: Income, Expense or Transfer (INV-CATEGORY-003). A
   * child has its parent's; the categories trigger gives it on insert and on a
   * move. A value built in code may leave it to the column default.
   */
  @Column({
    name: "category_type",
    type: "varchar",
    length: 10,
    default: "expense",
  })
  categoryType: CategoryType;

  @Column({ name: "auto_sign", type: "boolean", nullable: true })
  autoSign: boolean | null;

  /**
   * Counted as a deduction by the Tax Summary report. A subcategory of a
   * flagged parent counts too.
   */
  @Column({ name: "tax_deductible", type: "boolean", default: false })
  taxDeductible: boolean;

  /**
   * Left out of the Tax Summary report altogether: neither taxable income nor
   * an expense or deduction. A subcategory of a flagged parent is too.
   */
  @Column({ name: "tax_excluded", type: "boolean", default: false })
  taxExcluded: boolean;

  /**
   * The household member whose income or expense this is in the Tax Summary,
   * outside investment accounts (docs/specs/household-members.md section 3).
   * Null is not assigned; a subcategory with none takes its parent's.
   */
  @Column({ name: "household_member_id", type: "uuid", nullable: true })
  householdMemberId?: string | null;

  @ManyToOne(() => HouseholdMember, { nullable: true, onDelete: "SET NULL" })
  @JoinColumn({ name: "household_member_id" })
  householdMember?: HouseholdMember | null;

  @Column({ name: "is_system", default: false })
  isSystem: boolean;

  /**
   * The default-catalog entry this category is; null for one the person made
   * (docs/specs/default-categories.md). A default is hidden, never deleted.
   */
  @Column({
    name: "default_key",
    type: "varchar",
    length: 150,
    nullable: true,
  })
  defaultKey?: string | null;

  /** Out of use: offered nowhere, listed only (greyed) on the Categories page. */
  @Column({ name: "is_hidden", type: "boolean", default: false })
  isHidden?: boolean;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;
}
