"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/Button";
import { CARD_CLASS } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { fireApi, returnMixIsComplete } from "@/lib/fire";
import { getErrorMessage } from "@/lib/errors";
import {
  FireFileError,
  MAX_FIRE_FILE_BYTES,
  matchFileAccounts,
  downloadFireScenarioFile,
  parseFireScenarioFile,
} from "@/lib/fire-file";
import type { Account } from "@/types/account";
import type { FireInputs, FireScenario } from "@/types/fire";

interface FireScenarioBarProps {
  scenarios: FireScenario[];
  selectedId: string | null;
  inputs: FireInputs;
  /** This install's accounts, once loaded: names go into an export and picks are matched on import. */
  accounts: Account[] | null;
  onSelect: (id: string | null) => void;
  onSaved: (scenario: FireScenario) => void;
  onDeleted: (id: string) => void;
  /** A scenario file was read: show it as a new, unsaved scenario. */
  onImported: (inputs: FireInputs) => void;
}

const NEW_VALUE = "";

/** Pick, save, save as and delete scenarios (the spreadsheet's options). */
export function FireScenarioBar({
  scenarios,
  selectedId,
  inputs,
  accounts,
  onSelect,
  onSaved,
  onDeleted,
  onImported,
}: FireScenarioBarProps) {
  const t = useTranslations("fire.scenarios");
  const selected = scenarios.find((s) => s.id === selectedId) ?? null;
  const [name, setName] = useState(selected ? selected.name : "");
  const [nameFor, setNameFor] = useState<string | null>(selectedId);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  // The name field follows the selected scenario (info from previous render).
  if (nameFor !== selectedId) {
    setNameFor(selectedId);
    setName(selected ? selected.name : "");
  }

  const trimmed = name.trim();
  const canSave = trimmed.length > 0 && returnMixIsComplete(inputs) && !busy;

  const run = async (action: () => Promise<FireScenario>, success: string) => {
    setBusy(true);
    try {
      const saved = await action();
      toast.success(success);
      onSaved(saved);
    } catch (error) {
      toast.error(getErrorMessage(error, t("saveFailed")));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    selected
      ? run(
          () => fireApi.updateScenario(selected.id, { name: trimmed, inputs }),
          t("saved"),
        )
      : run(() => fireApi.createScenario(trimmed, inputs), t("saved"));

  const saveAsNew = () =>
    run(() => fireApi.createScenario(trimmed, inputs), t("saved"));

  const remove = async () => {
    if (!selected) return;
    setConfirming(false);
    setBusy(true);
    try {
      await fireApi.deleteScenario(selected.id);
      toast.success(t("deleted"));
      onDeleted(selected.id);
    } catch (error) {
      toast.error(getErrorMessage(error, t("deleteFailed")));
    } finally {
      setBusy(false);
    }
  };

  const exportFile = () =>
    downloadFireScenarioFile(trimmed || selected?.name || "", inputs, accounts);

  const importFile = async (file: File) => {
    try {
      if (file.size > MAX_FIRE_FILE_BYTES) throw new FireFileError("tooLarge");
      const parsed = parseFireScenarioFile(await file.text());
      // Set the name before the parent clears the selection so the follow-the-selection reset keeps it.
      setNameFor(null);
      setName(parsed.name);
      const matched = accounts
        ? matchFileAccounts(parsed.inputs, parsed.accounts, accounts)
        : { inputs: parsed.inputs, unmatched: [] as string[] };
      onImported(matched.inputs);
      toast.success(t("imported"));
      if (matched.unmatched.length > 0) {
        toast.error(
          t("importAccountsMissing", { names: matched.unmatched.join(", ") }),
        );
      }
    } catch (error) {
      toast.error(
        error instanceof FireFileError
          ? t(`importErrors.${error.reason}`)
          : t("importErrors.notJson"),
      );
    }
  };

  const options = [
    { value: NEW_VALUE, label: t("unsaved") },
    ...scenarios.map((s) => ({ value: s.id, label: s.name })),
  ];

  return (
    <section className={`${CARD_CLASS} p-4`}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <Select
            id="fire-scenario-select"
            label={t("scenario")}
            options={options}
            value={selectedId ?? NEW_VALUE}
            onChange={(e) =>
              onSelect(e.target.value === NEW_VALUE ? null : e.target.value)
            }
          />
        </div>
        <div className="w-full sm:w-64">
          <Input
            id="fire-scenario-name"
            label={t("name")}
            value={name}
            maxLength={100}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <Button className="w-full sm:w-auto" onClick={save} disabled={!canSave}>
          {t("save")}
        </Button>
        <Button
          className="w-full sm:w-auto"
          variant="outline"
          onClick={exportFile}
        >
          {t("export")}
        </Button>
        <Button
          className="w-full sm:w-auto"
          variant="outline"
          onClick={() => fileInput.current?.click()}
        >
          {t("import")}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label={t("importFile")}
          data-testid="fire-import-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void importFile(file);
          }}
        />
        {selected && (
          <>
            <Button
              className="w-full sm:w-auto"
              variant="outline"
              onClick={saveAsNew}
              disabled={
                !canSave ||
                trimmed.toLowerCase() === selected.name.toLowerCase()
              }
            >
              {t("saveAsNew")}
            </Button>
            <Button
              className="w-full sm:w-auto"
              variant="danger"
              onClick={() => setConfirming(true)}
              disabled={busy}
            >
              {t("delete")}
            </Button>
          </>
        )}
      </div>
      <ConfirmDialog
        isOpen={confirming}
        title={t("deleteTitle")}
        message={t("deleteMessage", { name: selected ? selected.name : "" })}
        confirmLabel={t("delete")}
        variant="danger"
        onConfirm={remove}
        onCancel={() => setConfirming(false)}
      />
    </section>
  );
}
