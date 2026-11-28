import React from "react";
import { Link } from "react-router-dom";
import useSidebar from "@/hooks/useSidebar";
import BrandMark, { BrandWordmark } from "@/components/BrandMark";

const SidebarLogo = ({ menuHover }) => {
  const [collapsed] = useSidebar();
  const expanded = !collapsed || menuHover;

  return (
    <div className="h-16 flex items-center justify-between px-4 border-b border-slate-200 dark:border-slate-800">
      <Link to="/dashboard" className="flex items-center gap-2.5 min-w-0 group">
        <BrandMark className="shrink-0 h-9 w-9" />
        {expanded && (
          <BrandWordmark className="text-base text-slate-900 dark:text-white tracking-tight" />
        )}
      </Link>
    </div>
  );
};

export default SidebarLogo;
