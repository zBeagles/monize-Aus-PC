import { Injectable, Logger, OnApplicationBootstrap } from "@nestjs/common";
import { I18nService } from "nestjs-i18n";
import { DataSource } from "typeorm";
import { withScopedDb } from "../common/db/scoped-db";
import { withSystemContext, withUserContext } from "../common/db/with-context";
import { syncDefaultCategories } from "./default-category-sync";

/**
 * Every build carries the whole default catalog: at each start, each person's
 * missing defaults are added (docs/specs/default-categories.md). A failure for
 * one person is logged and never stops the app.
 */
@Injectable()
export class DefaultCategoriesStartupService implements OnApplicationBootstrap {
  private readonly logger = new Logger(DefaultCategoriesStartupService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly i18n: I18nService,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const owners = await withSystemContext(() =>
        withScopedDb(
          this.dataSource,
          (m) =>
            m.query(
              "SELECT DISTINCT user_id FROM categories WHERE NOT is_system",
            ) as Promise<{ user_id: string }[]>,
        ),
      );
      for (const { user_id: userId } of owners) {
        await this.syncOne(userId);
      }
    } catch (error) {
      this.logger.error(
        `Default categories were not checked: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  private async syncOne(userId: string): Promise<void> {
    try {
      const { created } = await withUserContext(userId, () =>
        withScopedDb(this.dataSource, (m) =>
          syncDefaultCategories(m, this.i18n, userId),
        ),
      );
      if (created > 0) {
        this.logger.log(`Added ${created} default categories for ${userId}`);
      }
    } catch (error) {
      this.logger.error(
        `Default categories were not added for ${userId}: ${error instanceof Error ? error.message : error}`,
      );
    }
  }
}
