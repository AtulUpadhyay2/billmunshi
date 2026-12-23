import React, { useEffect, useState } from "react";
import { Icon } from "@iconify/react";
import Modal from "@/components/ui/Modal";
import { globalToast } from "@/utils/toast";
import { useCreateZohoAccount } from "@/services/zoho/zohoAccountService";

/**
 * Create a chart-of-accounts head in the client's Zoho Books, from the
 * bill line that needs it.
 *
 * Without this the operator left the app, made the head in Zoho, came
 * back and pressed Sync before they could pick it.
 *
 * Only line-usable heads are offered. A bank, a control account or an
 * equity head is the structure of the books; the server refuses those
 * and so does this list.
 */

const INPUT =
  "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white " +
  "dark:bg-slate-900 px-2.5 py-1.5 text-xs text-slate-900 dark:text-white " +
  "placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/40";

const LABEL =
  "block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1";

const ACCOUNT_TYPES = [
  { value: "expense", label: "Expense" },
  { value: "cost_of_goods_sold", label: "Cost of goods sold" },
  { value: "other_expense", label: "Other expense" },
  { value: "income", label: "Income" },
  { value: "other_income", label: "Other income" },
  { value: "fixed_asset", label: "Fixed asset" },
  { value: "other_current_asset", label: "Other current asset" },
];

const CreateZohoAccountDialog = ({
  open,
  onClose,
  organizationId,
  /** Prefill, normally the line description off the bill. */
  initialName = "",
  /** Sensible default for the feed: expense on a bill, income on a sale. */
  defaultAccountType = "expense",
  /** For the audit entry: which bill this was done from. */
  billModule,
  billId,
  /** Called with the created (or chosen existing) account. */
  onCreated,
}) => {
  const [name, setName] = useState(initialName);
  const [accountType, setAccountType] = useState(defaultAccountType);
  const [description, setDescription] = useState("");
  const [candidates, setCandidates] = useState(null);

  const { mutateAsync: createAccount, isPending } = useCreateZohoAccount();

  // Re-read the prefill when reopened against a different line.
  useEffect(() => {
    if (!open) return;
    setName(initialName || "");
    setAccountType(defaultAccountType || "expense");
    setDescription("");
    setCandidates(null);
  }, [open, initialName, defaultAccountType]);

  const submit = async (force) => {
    if (!name.trim()) {
      globalToast.error("Enter the account name.");
      return;
    }
    try {
      const created = await createAccount({
        organizationId,
        account_name: name.trim(),
        account_type: accountType,
        description: description.trim(),
        ...(billModule && billId
          ? { bill_module: billModule, bill_id: billId }
          : {}),
        ...(force ? { force: true } : {}),
      });
      globalToast.success(created.detail || "Account created in Zoho Books.");
      // Not fatal: the head exists either way, but the operator should
      // know the duplicate check did not run.
      if (created.search_warning) globalToast.warning(created.search_warning);
      onCreated?.(created);
      onClose?.();
    } catch (err) {
      const body = err?.data;
      if (err?.status === 409) {
        setCandidates(body || {});
        return;
      }
      globalToast.error(
        body?.detail || err?.message || "Could not create the account.",
      );
    }
  };

  const localMatches = candidates?.existing_local || [];
  const zohoMatches = candidates?.existing_in_zoho || [];

  return (
    <Modal
      activeModal={open}
      onClose={onClose}
      title="Create account in Zoho Books"
      className="max-w-lg"
    >
      <div className="space-y-3 p-1">
        {!candidates && (
          <>
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-blue-50/60 dark:bg-blue-950/20 border border-blue-100 dark:border-blue-900/60">
              <Icon
                icon="heroicons:information-circle"
                className="text-blue-600 dark:text-blue-400 text-base shrink-0 mt-0.5"
              />
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                This creates the head in the client's Zoho Books, where it
                stays and appears in their reports. Bank and control accounts
                cannot be created here.
              </div>
            </div>

            <div>
              <label className={LABEL}>
                Account name<span className="text-rose-600"> *</span>
              </label>
              <input
                className={INPUT}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Housekeeping Equipment"
              />
            </div>

            <div>
              <label className={LABEL}>
                Account type<span className="text-rose-600"> *</span>
              </label>
              <select
                className={INPUT}
                value={accountType}
                onChange={(e) => setAccountType(e.target.value)}
              >
                {ACCOUNT_TYPES.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={LABEL}>Description</label>
              <input
                className={INPUT}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional"
              />
            </div>
          </>
        )}

        {candidates && (
          <>
            <div className="flex items-start gap-2.5 p-3 rounded-lg bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/60">
              <Icon
                icon="heroicons:exclamation-triangle"
                className="text-amber-600 dark:text-amber-500 text-base shrink-0 mt-0.5"
              />
              <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                {candidates.detail}
              </div>
            </div>

            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {localMatches.map((match) => (
                <button
                  key={match.id}
                  type="button"
                  onClick={() => {
                    onCreated?.({
                      id: match.id,
                      account_id: match.account_id,
                      account_name: match.account_name,
                    });
                    onClose?.();
                  }}
                  className="w-full text-left p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:border-blue-400 hover:bg-blue-50/40 dark:hover:bg-blue-950/20"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {match.account_name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    click to use this one
                  </div>
                </button>
              ))}

              {/* In Zoho but not synced here, so there is no local row to
                  select yet. Running the sync is what makes it pickable. */}
              {zohoMatches.map((match) => (
                <div
                  key={match.account_id}
                  className="p-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40"
                >
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {match.account_name}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">
                    already in Zoho but not synced here — run the accounts
                    sync to pick it
                  </div>
                </div>
              ))}
            </div>

            {candidates.search_warning && (
              <div className="text-[11px] text-amber-700 dark:text-amber-500">
                {candidates.search_warning}
              </div>
            )}
          </>
        )}

        <div className="flex justify-end gap-2 pt-2.5 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            Cancel
          </button>
          {candidates ? (
            <button
              type="button"
              disabled={isPending}
              onClick={() => submit(true)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              <Icon icon="heroicons:plus" className="text-sm" />
              It's a different account — create it
            </button>
          ) : (
            <button
              type="button"
              disabled={isPending}
              onClick={() => submit(false)}
              className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-60"
            >
              {isPending ? (
                <Icon icon="heroicons:arrow-path" className="text-sm animate-spin" />
              ) : (
                <Icon icon="heroicons:plus" className="text-sm" />
              )}
              Create in Zoho
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
};

export default CreateZohoAccountDialog;
