import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
} from "@nestjs/common";
import { Observable, from } from "rxjs";
import { mergeMap } from "rxjs/operators";
import { ScheduledTransactionMatchService } from "./scheduled-transaction-match.service";

/**
 * Pays held matches whose transaction has become reconciled: after any write to
 * transactions (every reconcile route is one), and before the Bills & Deposits
 * list is read, which catches a reconcile made any other way.
 */
@Injectable()
export class HeldMatchInterceptor implements NestInterceptor {
  private readonly logger = new Logger(HeldMatchInterceptor.name);

  constructor(private readonly matches: ScheduledTransactionMatchService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== "http") return next.handle();
    const req = context.switchToHttp().getRequest();
    const userId: string | undefined = req.user?.id;
    const path: string = req.path ?? "";
    // A delegate's view or write never pays the owner's bill.
    if (!userId || req.user?.isActing) return next.handle();
    if (req.method === "GET") {
      return /\/scheduled-transactions\/?$/.test(path)
        ? from(this.finalise(userId)).pipe(mergeMap(() => next.handle()))
        : next.handle();
    }
    if (!/\/transactions(\/|$)/.test(path)) return next.handle();
    return next.handle().pipe(
      mergeMap(async (result) => {
        await this.finalise(userId);
        return result;
      }),
    );
  }

  /** Never fails the request it rides on: the hold stays for next time. */
  private async finalise(userId: string): Promise<void> {
    try {
      await this.matches.finalise(userId);
    } catch (error) {
      this.logger.warn(
        `Could not pay held matches: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
