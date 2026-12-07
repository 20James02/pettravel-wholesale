"use client";

import { MessageCircle, Users } from "lucide-react";
import { useI18n } from "@/components/I18nProvider";
import { useContactChannel } from "@/components/ContactChannelProvider";

export function FooterContactCard() {
  const { ui } = useI18n();
  const contact = useContactChannel();

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3.5">
      <div className="text-xs font-bold text-slate-900">
        {ui.footerContactTitle}
      </div>
      <div className="mt-1 text-[11px] font-semibold text-slate-600">
        {contact.adminName} ·{" "}
        <span className="font-mono font-bold text-teal-800">
          {contact.label}: {contact.adminPhone}
        </span>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <a
          href={contact.buildChatUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-bold text-white shadow-2xs transition-colors ${
            contact.isWhatsApp
              ? "bg-emerald-600 hover:bg-emerald-700"
              : "bg-blue-600 hover:bg-blue-700"
          }`}
        >
          <MessageCircle className="h-3.5 w-3.5" />
          {ui.directSupportBtn}
        </a>
        {contact.groupUrl && (
          <a
            href={contact.groupUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-[11px] font-bold text-slate-700 hover:border-teal-600 hover:text-teal-700"
          >
            <Users className="h-3.5 w-3.5 text-teal-600" />
            {ui.joinWholesaleGroupBtn}
          </a>
        )}
      </div>
    </div>
  );
}
