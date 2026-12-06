import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState, type ReactNode } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/overlays";
import { ApiError } from "@/data/simulate";
import { useMediaQuery } from "@/hooks";
import { resolveTheme, useUi } from "@/stores/ui";

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        refetchOnWindowFocus: false,
        retry: (failureCount, error) => {
          // Do not retry client errors such as 404 or validation failures.
          if (error instanceof ApiError && error.status < 500) return false;
          return failureCount < 2;
        },
      },
      mutations: { retry: false },
    },
  });
}

/** Keeps the `dark` class on <html> in sync with the theme preference. */
function ThemeSync() {
  const theme = useUi((s) => s.theme);
  const prefersDark = useMediaQuery("(prefers-color-scheme: dark)");
  const resolved = resolveTheme(theme, prefersDark);
  useEffect(() => {
    document.documentElement.classList.toggle("dark", resolved === "dark");
    document.documentElement.style.colorScheme = resolved;
  }, [resolved]);
  return null;
}

export function AppProviders({ children, client }: { children: ReactNode; client?: QueryClient }) {
  const [queryClient] = useState(() => client ?? createQueryClient());
  const theme = useUi((s) => s.theme);
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={300}>
        <ThemeSync />
        {children}
        <Toaster position="bottom-right" richColors closeButton theme={theme} />
      </TooltipProvider>
    </QueryClientProvider>
  );
}
