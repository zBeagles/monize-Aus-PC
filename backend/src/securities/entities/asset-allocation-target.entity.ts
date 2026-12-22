import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
  UpdateDateColumn,
} from "typeorm";
import { User } from "../../users/entities/user.entity";

export interface AllocationTarget {
  /** A canonical asset-class key, "other", or the owner's own class name. */
  assetClass: string;
  targetPercent: number;
}

/**
 * The owner's target asset mix (docs/specs/target-allocation.md): one row per
 * owner, so saving replaces the whole mix in one statement.
 */
@Entity("asset_allocation_targets")
export class AssetAllocationTarget {
  @PrimaryColumn({ type: "uuid", name: "user_id" })
  userId: string;

  @ManyToOne(() => User, { onDelete: "CASCADE" })
  @JoinColumn({ name: "user_id" })
  user?: User;

  @Column({ type: "jsonb" })
  targets: AllocationTarget[];

  @CreateDateColumn({ name: "created_at", type: "timestamptz" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at", type: "timestamptz" })
  updatedAt: Date;
}
