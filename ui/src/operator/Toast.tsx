import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

type ToastApi = {
  toast: (message: string, bad?: boolean) => void;
  /** Run an action; show any problem to the operator instead of failing silently. */
  attempt: <T>(action: () => Promise<T>) => Promise<T | undefined>;
};

const Context = createContext<ToastApi | null>(null);
export const useToast = () => useContext(Context)!;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<{ message: string; bad: boolean } | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const toast = useCallback((message: string, bad = false) => {
    setShown({ message, bad });
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShown(null), bad ? 6000 : 2500);
  }, []);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const api = useMemo<ToastApi>(
    () => ({
      toast,
      attempt: async (action) => {
        try {
          return await action();
        } catch (error) {
          toast(error instanceof Error ? error.message : "Something went wrong.", true);
          return undefined;
        }
      },
    }),
    [toast],
  );

  return (
    <Context.Provider value={api}>
      {children}
      <div id="toast" role="status" className={shown?.bad ? "bad" : ""} hidden={!shown}>
        {shown?.message}
      </div>
    </Context.Provider>
  );
}
