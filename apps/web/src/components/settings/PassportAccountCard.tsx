import { ChevronRight, LogOut, ShieldCheck } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { SETTINGS_CARD_ICON_CLASSNAME, SETTINGS_ITEM_TITLE_CLASSNAME } from "./settings-ui";

const ROW_CLASSNAME = "h-auto min-h-12 w-full justify-start gap-3 whitespace-normal rounded-none px-4 py-3 text-left text-xs font-normal leading-5 text-slate-800 hover:bg-workspace-hover focus-visible:ring-inset focus-visible:ring-offset-0 active:scale-100";

export const PassportAccountCard = ({ onLogout, isLoggingOut }: { onLogout: () => void; isLoggingOut: boolean }) => {
  const { t } = useTranslation();

  return (
    <Card className="w-full min-w-0 overflow-hidden shadow-none">
      <CardContent className="divide-y divide-slate-100 p-0">
        <Button asChild variant="ghost" className={ROW_CLASSNAME}>
          <a href="/auth/account?section=security">
            <ShieldCheck className={SETTINGS_CARD_ICON_CLASSNAME} aria-hidden="true" />
            <span className={`min-w-0 flex-1 ${SETTINGS_ITEM_TITLE_CLASSNAME}`}>{t("accountInfo.passportName")}</span>
            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
          </a>
        </Button>
        <Button type="button" variant="ghost" className={ROW_CLASSNAME} onClick={onLogout} disabled={isLoggingOut}>
          <LogOut className={SETTINGS_CARD_ICON_CLASSNAME} aria-hidden="true" />
          <span className={SETTINGS_ITEM_TITLE_CLASSNAME}>{isLoggingOut ? t("session.loggingOut") : t("session.logout")}</span>
        </Button>
      </CardContent>
    </Card>
  );
};
