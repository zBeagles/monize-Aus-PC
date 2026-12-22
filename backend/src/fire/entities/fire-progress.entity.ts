import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from "typeorm";
import { FireScenario } from "./fire-scenario.entity";

/**
 * Where a saved scenario's projection stood in one month
 * (docs/specs/fire-projection.md section 9). The month's row is overwritten
 * until the month ends.
 */
@Entity("fire_progress")
export class FireProgress {
  @PrimaryGeneratedColumn("uuid")
  id: string;

  @Column({ type: "uuid", name: "user_id" })
  userId: string;

  @Column({ type: "uuid", name: "scenario_id" })
  scenarioId: string;

  @ManyToOne(() => FireScenario, { onDelete: "CASCADE" })
  @JoinColumn({ name: "scenario_id" })
  scenario?: FireScenario;

  /** The month's first day, yyyy-MM-dd. */
  @Column({ type: "date" })
  month: string;

  @Column({ type: "integer", name: "fire_year", nullable: true })
  fireYear: number | null;

  @Column({ type: "integer", name: "funds_run_out_year", nullable: true })
  fundsRunOutYear: number | null;

  @Column({ type: "varchar", length: 64, name: "inputs_fingerprint" })
  inputsFingerprint: string;

  @CreateDateColumn({ name: "created_at" })
  createdAt: Date;

  @UpdateDateColumn({ name: "updated_at" })
  updatedAt: Date;
}
