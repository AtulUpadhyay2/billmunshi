import React, { useState } from "react";
import Icon from "@/components/ui/Icon";
import Modal from "@/components/ui/Modal";
import {
  BTN_PRIMARY,
  BTN_SECONDARY,
  CONTROL,
  CONTROL_TEXTAREA,
  FIELD_LABEL,
} from "@/constants/ui";
import {
  fetchPartyDetails,
  useSavePartyDetails,
} from "@/services/tally/tallyPartyDetailService";
import { globalToast } from "@/utils/toast";

const SECTIONS = [
  {
    title: "Bank details",
    fields: [
      { name: "bank_name", label: "Bank name", maxLength: 100 },
      { name: "account_number", label: "Account number", maxLength: 40, inputMode: "numeric" },
      { name: "ifsc", label: "IFSC", maxLength: 20, upper: true },
    ],
  },
  {
    title: "Contact info",
    fields: [
      { name: "phone", label: "Phone", maxLength: 25, inputMode: "tel" },
      { name: "email", label: "Email", maxLength: 254, inputMode: "email" },
      { name: "address", label: "Address", maxLength: 500, multiline: true },
    ],
  },
];

const EMPTY = Object.fromEntries(
  SECTIONS.flatMap((s) => s.fields.map((f) => [f.name, ""])),
);

/**
 * One vendor's or customer's bank and contact details.
 *
 * Opens on the masked values. The full ones are fetched only when the
 * admin asks to see them, live in this component's state and nowhere
 * else, and are gone when the dialog closes — so the parent mounts it
 * per ledger rather than keeping it around.
 */
const PartyDetailsModal = ({ organizationId, ledger, masked, onClose }) => {
  const [values, setValues] = useState(masked ? null : EMPTY);
  const [errors, setErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const { mutateAsync: save, isPending: saving } = useSavePartyDetails();

  const reveal = async () => {
    setLoading(true);
    try {
      setValues(await fetchPartyDetails(organizationId, ledger.id));
    } catch (err) {
      globalToast.error(err?.message || "Could not load the details");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrors({});
    try {
      await save({ organizationId, ledgerId: ledger.id, values });
      globalToast.success("Details saved");
      onClose();
    } catch (err) {
      const fieldErrors = Object.fromEntries(
        Object.keys(EMPTY)
          .filter((name) => err?.data?.[name])
          .map((name) => [name, [].concat(err.data[name])[0]]),
      );
      setErrors(fieldErrors);
      if (Object.keys(fieldErrors).length === 0) {
        globalToast.error(err?.message || "Could not save the details");
      }
    }
  };

  const renderField = (field) => {
    if (!values) {
      return (
        <div className="text-xs font-mono text-slate-900 dark:text-white min-h-4">
          {masked?.[field.name] || (
            <span className="font-sans text-slate-400 dark:text-slate-500">Not added</span>
          )}
        </div>
      );
    }
    const Control = field.multiline ? "textarea" : "input";
    return (
      <>
        <Control
          id={`party-${field.name}`}
          {...(field.multiline ? { rows: 2 } : { type: "text" })}
          value={values[field.name]}
          onChange={(e) => {
            const next = field.upper ? e.target.value.toUpperCase() : e.target.value;
            setValues((prev) => ({ ...prev, [field.name]: next }));
          }}
          maxLength={field.maxLength}
          inputMode={field.inputMode}
          autoComplete="off"
          spellCheck={false}
          className={field.multiline ? CONTROL_TEXTAREA : CONTROL}
        />
        {errors[field.name] && (
          <p className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
            {errors[field.name]}
          </p>
        )}
      </>
    );
  };

  return (
    <Modal
      title={ledger.name}
      activeModal
      onClose={onClose}
      centered
      className="max-w-lg"
      footerContent={
        <>
          <button type="button" onClick={onClose} className={BTN_SECONDARY}>
            {values ? "Cancel" : "Close"}
          </button>
          {values ? (
            <button
              type="submit"
              form="party-details-form"
              disabled={saving}
              className={BTN_PRIMARY}
            >
              {saving ? "Saving…" : "Save details"}
            </button>
          ) : (
            <button type="button" onClick={reveal} disabled={loading} className={BTN_PRIMARY}>
              <Icon icon="heroicons:eye" className="text-sm" />
              {loading ? "Loading…" : "View and edit"}
            </button>
          )}
        </>
      }
    >
      <form id="party-details-form" onSubmit={handleSubmit} noValidate className="space-y-4">
        {SECTIONS.map((section) => (
          <section key={section.title}>
            <h3 className="mb-2 text-xs font-bold text-slate-900 dark:text-white">
              {section.title}
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {section.fields.map((field) => (
                <div key={field.name} className={field.multiline ? "sm:col-span-2" : ""}>
                  <label
                    htmlFor={values ? `party-${field.name}` : undefined}
                    className={FIELD_LABEL}
                  >
                    {field.label}
                  </label>
                  {renderField(field)}
                </div>
              ))}
            </div>
          </section>
        ))}
        <p className="flex items-start gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <Icon icon="heroicons:lock-closed" className="mt-px shrink-0 text-xs" />
          Stored encrypted. Only account admins can see or edit these, and each view is
          recorded.
        </p>
      </form>
    </Modal>
  );
};

export default PartyDetailsModal;
