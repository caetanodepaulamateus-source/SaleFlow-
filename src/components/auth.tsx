"use client";

import type { User } from "@supabase/supabase-js";
import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type AuthState = {
  /** No modo de teste não há login: `ready` vira true e `user` fica null. */
  ready: boolean;
  user: User | null;
  needsLogin: boolean;
};

const Ctx = createContext<AuthState>({ ready: false, user: null, needsLogin: false });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<AuthState>({ ready: false, user: null, needsLogin: false });

  useEffect(() => {
    // Só decide no navegador: evita renderizar dados (e datas) durante o build.
    if (!supabase) {
      queueMicrotask(() => setState({ ready: true, user: null, needsLogin: false }));
      return;
    }
    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user ?? null;
      setState({ ready: true, user, needsLogin: !user });
    });
    const { data } = supabase.auth.onAuthStateChange((_e, session) => {
      const user = session?.user ?? null;
      setState({ ready: true, user, needsLogin: !user });
    });
    return () => data.subscription.unsubscribe();
  }, []);

  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
