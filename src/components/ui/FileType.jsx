import { Icon } from "@iconify/react";

const EXCEL = { label: "Excel", icon: "mdi:file-excel", tone: "text-emerald-600 dark:text-emerald-400" };
const TYPES = {
  xlsx: EXCEL,
  xls: EXCEL,
  xlsm: EXCEL,
  csv: { label: "CSV", icon: "mdi:file-delimited", tone: "text-sky-600 dark:text-sky-400" },
  pdf: { label: "PDF", icon: "mdi:file-pdf-box", tone: "text-rose-600 dark:text-rose-400" },
};

/** The kind of an uploaded file, read from its name: icon and label. */
const FileType = ({ name }) => {
  const type = TYPES[String(name || "").split(".").pop().toLowerCase()];
  if (!type) return "—";
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Icon icon={type.icon} className={`text-lg shrink-0 ${type.tone}`} />
      {type.label}
    </span>
  );
};

export default FileType;
