"use client";

import { useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { GuideSteps } from "./GuideSteps";
import {
  SEGMENTED_GROUP_CLASS,
  segmentClass,
} from "@/components/ui/segmented-control";
import { useNumberFormat } from "@/hooks/useNumberFormat";
import { emailReceiptsApi } from "@/lib/email-receipts-api";
import { getErrorMessage } from "@/lib/errors";
import type {
  ExportImportResult,
  ExportReceiptSource,
} from "@/types/email-receipts";

const SOURCES: readonly ExportReceiptSource[] = ["paypal", "amazon"];
const ACCEPT = ".csv,text/csv";

/**
 * Upload of a PayPal activity or Amazon order export (CSV). Each purchase in
 * the file becomes a receipt that is matched to a bank or card transaction by
 * amount within 3 days and proposed for review, exactly as an email receipt
 * is; nothing is applied without the person. No mail server is needed.
 */
export function ExportImportCard({
  onImported,
}: {
  /** Called after a file was read, so a list beside the card can load again. */
  onImported?: () => void;
} = {}) {
  const t = useTranslations("emailReceipts.mailbox.exportImport");
  const { formatNumber } = useNumberFormat();
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  const [source, setSource] = useState<ExportReceiptSource>("paypal");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExportImportResult | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const count = (n: number) => formatNumber(n, 0);

  const choose = (next: ExportReceiptSource) => {
    setSource(next);
    setResult(null);
    setProblem(null);
  };

  const handleChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    setResult(null);
    setProblem(null);
    setFile(event.target.files?.[0] ?? null);
  };

  const handleImport = async () => {
    if (file === null) return;
    setBusy(true);
    setResult(null);
    setProblem(null);
    try {
      const answer = await emailReceiptsApi.mailbox.importExport(source, file);
      setResult(answer);
      onImported?.();
      if (answer.error === null) {
        setFile(null);
        if (inputRef.current) inputRef.current.value = "";
      }
    } catch (error) {
      const message = getErrorMessage(error, t("failed"));
      setProblem(message);
      toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  const sourceName = t(`sources.${source}`);

  return (
    <Card padding="md" as="section" aria-labelledby={`${id}-title`}>
      <div className="space-y-4">
        <div>
          <h3
            id={`${id}-title`}
            className="text-base font-semibold text-gray-900 dark:text-gray-100"
          >
            {t("title")}
          </h3>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            {t("description")}
          </p>
        </div>

        <div
          role="group"
          aria-label={t("sourceLabel")}
          className={SEGMENTED_GROUP_CLASS}
        >
          {SOURCES.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={source === option}
              disabled={busy}
              onClick={() => choose(option)}
              className={segmentClass(source === option)}
            >
              {t(`sources.${option}`)}
            </button>
          ))}
        </div>

        <div className="space-y-2">
          <label
            htmlFor={`${id}-file`}
            className="block text-sm font-medium text-gray-700 dark:text-gray-300"
          >
            {t("fileLabel", { source: sourceName })}
          </label>
          {/* The native control's button and "no file" text are the browser's,
              in the browser's language: it is hidden and labelled here instead. */}
          <input
            id={`${id}-file`}
            ref={inputRef}
            type="file"
            accept={ACCEPT}
            onChange={handleChange}
            disabled={busy}
            className="sr-only"
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {t("chooseFile")}
            </Button>
            <span className="break-all text-sm text-gray-600 dark:text-gray-400">
              {file ? file.name : t("noFileChosen")}
            </span>
          </div>
        </div>

        <Button
          variant="primary"
          isLoading={busy}
          disabled={file === null}
          onClick={() => void handleImport()}
        >
          {t("button", { source: sourceName })}
        </Button>

        {problem && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {problem}
          </p>
        )}

        {result && (
          <div role="status" className="space-y-1 text-sm">
            {result.error !== null ? (
              <p className="text-red-700 dark:text-red-400">
                {t(`errors.${result.error}`, {
                  source: t(`sources.${result.source}`),
                })}
              </p>
            ) : (
              <>
                <p className="text-gray-700 dark:text-gray-300">
                  {t("result.summary", {
                    receipts: count(result.receipts),
                    stored: count(result.stored),
                    duplicates: count(result.duplicates),
                  })}
                </p>
                {result.held > 0 && (
                  <p className="text-gray-700 dark:text-gray-300">
                    {t("result.held", { count: result.held })}
                  </p>
                )}
                {result.unreadableRows > 0 && (
                  <p className="text-amber-700 dark:text-amber-400">
                    {t("result.unreadable", { count: result.unreadableRows })}
                  </p>
                )}
                <p className="text-gray-700 dark:text-gray-300">
                  {result.busy
                    ? t("result.busy")
                    : t("result.processed", { count: result.processed })}
                </p>
              </>
            )}
          </div>
        )}

        <details className="border-t border-gray-200 pt-3 text-sm dark:border-gray-700">
          <summary className="cursor-pointer font-medium text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-400">
            {t("guide.toggle")}
          </summary>
          <div className="mt-3 space-y-4 text-gray-700 dark:text-gray-300">
            <section>
              <h4 className="font-medium text-gray-900 dark:text-gray-100">
                {t("guide.paypal.title")}
              </h4>
              <GuideSteps
                items={(["step1", "step2", "step3", "step4"] as const).map(
                  (k) => t(`guide.paypal.${k}`),
                )}
              />
            </section>
            <section>
              <h4 className="font-medium text-gray-900 dark:text-gray-100">
                {t("guide.amazon.title")}
              </h4>
              <GuideSteps
                items={(["step1", "step2", "step3"] as const).map((k) =>
                  t(`guide.amazon.${k}`),
                )}
              />
              <p className="mt-2">
                <a
                  href="https://chromewebstore.google.com/detail/order-history-exporter-fo/fipfbjgikgcggcebnefmamgemoehfgof"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-blue-700 hover:underline focus-visible:ring-2 focus-visible:ring-blue-500 dark:text-blue-400"
                >
                  {t("guide.amazon.extensionLink")}
                </a>
              </p>
            </section>
            <section>
              <h4 className="font-medium text-gray-900 dark:text-gray-100">
                {t("guide.amazonOrders.title")}
              </h4>
              <GuideSteps
                items={(["step1", "step2", "step3"] as const).map((k) =>
                  t(`guide.amazonOrders.${k}`),
                )}
              />
            </section>
            <p className="text-gray-600 dark:text-gray-400">{t("guide.tip")}</p>
          </div>
        </details>
      </div>
    </Card>
  );
}
