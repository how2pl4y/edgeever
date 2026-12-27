import { createElement, useEffect, useState } from "react";
import { LockKeyhole, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { useAppearanceTheme } from "@/components/ThemeProvider";

// Keep the SDK vendored source intact. Its open Shadow DOM allows this app to
// apply its own control sizes and typography after the SDK's default sheet.
let passportStyleSheet: CSSStyleSheet | undefined;

const stylePassportUi = (element: HTMLElement | null) => {
  const root = element?.shadowRoot;
  if (!root) return;
  if (!passportStyleSheet) {
    passportStyleSheet = new CSSStyleSheet();
    passportStyleSheet.replaceSync(`
      :host(key1017-login-button) a.primary {
        width: 100%;
        justify-content: center;
        border-radius: var(--radius, 0.5rem);
        font-weight: 600;
      }
      :host(key1017-login-button) a.primary:hover {
        background: rgb(var(--brand-green-700-rgb));
      }
      .trigger { background: transparent; border-color: transparent; backdrop-filter: none; }
      .trigger:hover { background: var(--hover); border-color: var(--line); }
      .portrait { background: var(--key-accent); font-weight: 600; }
      [popover] { border-radius: var(--radius, 0.75rem); padding: 8px; }
      [popover] a, [popover] button { border-radius: 6px; padding: 8px 10px; line-height: 1.25rem; }
      .identity strong { font-size: 0.875rem; font-weight: 600; }
      .identity small { font-size: 0.75rem; }
      [popover] strong { font-size: 0.875rem; font-weight: 600; }
      .sdk-toast output { font-size: 0.75rem; line-height: 1.25rem; }
    `);
  }
  if (!root.adoptedStyleSheets.includes(passportStyleSheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, passportStyleSheet];
  }
};

const usePassportUi = () => {
  const [ready, setReady] = useState(() => typeof customElements !== "undefined" && Boolean(customElements.get("key1017-account")));

  useEffect(() => {
    if (ready || typeof CSSStyleSheet === "undefined" || typeof HTMLElement.prototype.showPopover !== "function") return;
    let active = true;
    void import("@/lib/1017k-ui.js").then(() => {
      if (active) setReady(true);
    }).catch(() => {
      // The ordinary links remain available in browsers without Web Components support.
    });
    return () => { active = false; };
  }, [ready]);

  return ready;
};

interface PassportLoginButtonProps {
  origin: string;
  returnTo: string;
}

export const PassportLoginButton = ({ origin, returnTo }: PassportLoginButtonProps) => {
  const ready = usePassportUi();
  const { resolvedTheme } = useAppearanceTheme();
  const { t } = useTranslation();
  const label = t("accountInfo.passportName");

  if (ready && window.location.origin === origin) {
    return createElement("key1017-login-button", {
      key: label + returnTo,
      ref: stylePassportUi,
      className: "edgeever-passport-login",
      theme: resolvedTheme,
      label,
      "return-to": returnTo,
    });
  }

  return (
    <Button asChild variant="solid" className="h-11 w-full rounded-lg font-semibold">
      <a href={`${origin}/auth/login?returnTo=${encodeURIComponent(returnTo)}`}>{label}</a>
    </Button>
  );
};

export const PassportAccountMenu = ({ compact = false }: { compact?: boolean }) => {
  const ready = usePassportUi();
  const { resolvedTheme } = useAppearanceTheme();
  const { t } = useTranslation();

  if (ready) {
    return createElement("key1017-account", {
      ref: stylePassportUi,
      className: "edgeever-passport-account",
      theme: resolvedTheme,
      ...(compact ? { compact: "" } : {}),
    });
  }

  return (
    <Button asChild variant="ghost" size="icon" className="h-11 w-11 rounded-full" aria-label={t("accountInfo.passportName")}>
      <a href="/auth/account?section=profile"><UserRound className="h-5 w-5" aria-hidden="true" /></a>
    </Button>
  );
};

export const PassportLoginScreen = ({ origin, returnTo = "/", accessDenied, signedOut, guest }: {
  origin: string;
  returnTo?: string;
  accessDenied?: boolean;
  signedOut?: boolean;
  guest?: boolean;
}) => {
  const { t } = useTranslation();

  return (
    <main className="relative flex h-[100dvh] items-center justify-center bg-workspace-canvas px-4 py-8 text-slate-950">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_15%,rgb(var(--brand-green-rgb)/0.045),transparent_42%)]" />
      <section className="relative w-full max-w-[400px] space-y-6 rounded-2xl border border-slate-200 bg-card/95 p-8 shadow-[0_20px_50px_rgb(0_0_0/0.08)] backdrop-blur-md">
        <div className="flex items-center gap-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-white shadow-[0_8px_18px_-8px_rgb(var(--brand-green-rgb)/0.45)]">
            <LockKeyhole className="h-5.5 w-5.5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h1 className="text-xl font-bold leading-tight tracking-tight text-slate-900">{guest ? t("login.passportGuestTitle") : signedOut ? t("login.passportSignedOut") : t("login.title")}</h1>
            <p className="mt-1 text-xs font-medium tracking-wide text-slate-500">{guest ? t("login.passportGuestDescription") : t("login.subtitle")}</p>
          </div>
        </div>
        {accessDenied && <p role="alert" className="rounded-lg border border-rose-100 bg-rose-50/80 px-3.5 py-3 text-xs leading-5 text-rose-800">{t("login.passportAccessDenied")}</p>}
        {guest ? (
          <div className="flex justify-center"><PassportAccountMenu /></div>
        ) : <PassportLoginButton origin={origin} returnTo={returnTo} />}
      </section>
    </main>
  );
};
