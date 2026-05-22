"use client";

import { useEffect, useState } from "react";
import { useTranslations, useLocale } from "next-intl";
import { useAuth } from "@/hooks/use-auth";
import { useRouter, usePathname } from "@/i18n/routing";

type AuthGuardProps = {
  children: React.ReactNode;
};

export function AuthGuard({ children }: AuthGuardProps) {
  const tCommon = useTranslations("common");
  const { isAuthenticated, loading, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const currentLocale = useLocale();
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (loading) return;

    // Check both auth context AND localStorage token
    const hasToken =
      typeof window !== "undefined" &&
      !!localStorage.getItem("access_token");

    if (!isAuthenticated && !hasToken) {
      router.replace("/login");
    } else {
      setChecked(true);
    }
  }, [loading, isAuthenticated, router]);

  // Sync URL locale to the subscriber's stored preferred_language —
  // fixes Junior's case (Mega Print May 18): he previously clicked
  // the language switcher and his URL stayed at /en/. Now any
  // authenticated user lands on /<their-preferred-language>/.
  useEffect(() => {
    if (loading || !user?.preferred_language) return;
    const desired = user.preferred_language;
    const supported = ["pt-BR", "es", "en"];
    if (!supported.includes(desired)) return;
    if (desired !== currentLocale) {
      router.replace(pathname, { locale: desired });
    }
  }, [loading, user?.preferred_language, currentLocale, pathname, router]);

  if (loading || !checked) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-text-muted">{tCommon("loading")}</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
