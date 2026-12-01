import React, { useEffect, useState } from "react";
import Icon from "@/components/ui/Icon";
import { getApiUrl } from "@/config/api";

/**
 * WhatsApp support button.
 *
 * The number lives in the Django admin (Common → WhatsApp Support), so
 * it can change without a deploy, and the button renders only once one
 * is configured and switched on — an empty number would otherwise ship a
 * link to nowhere.
 *
 * Two shapes, matching the support chat beside it:
 *   - <WhatsAppHeaderButton/>: icon in the app header.
 *   - <WhatsAppLauncher/>: floating pill on the public website.
 */
const useWhatsAppUrl = () => {
  const [url, setUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Plain fetch, not the authenticated client: this renders on
        // the public site too, and a stale token must not turn a
        // marketing button into a 401 and a redirect.
        const res = await fetch(getApiUrl("/site/whatsapp/"));
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled && data?.enabled && data.url) setUrl(data.url);
      } catch {
        // A marketing button is not worth a console error or a retry;
        // without a number there is simply nothing to show.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return url;
};

const LABEL = "Chat with us on WhatsApp";

export const WhatsAppHeaderButton = ({ className = "" }) => {
  const url = useWhatsAppUrl();
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={LABEL}
      title={LABEL}
      className={`inline-flex items-center justify-center w-8 h-8 rounded-lg text-emerald-600 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${className}`}
    >
      <Icon icon="mdi:whatsapp" className="text-lg" />
    </a>
  );
};

export const WhatsAppLauncher = () => {
  const url = useWhatsAppUrl();
  if (!url) return null;
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={LABEL}
      title={LABEL}
      // Sits above the support chat pill rather than beside it, so
      // neither covers the other on a phone.
      className="fixed z-[99990] bottom-20 right-5 inline-flex items-center justify-center w-12 h-12 rounded-full text-white bg-[#25D366] hover:bg-[#1fb855] shadow-lg shadow-black/20 transition-colors"
    >
      <Icon icon="mdi:whatsapp" className="text-2xl" />
    </a>
  );
};

export default WhatsAppLauncher;
