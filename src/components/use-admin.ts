"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

/**
 * true = conta do dono do Anotou (e-mail na tabela "admins"). null = ainda conferindo.
 * No modo de teste (sem Supabase) não existe conta, então libera.
 */
export function useIsAdmin(): boolean | null {
  const [admin, setAdmin] = useState<boolean | null>(supabase ? null : true);
  useEffect(() => {
    supabase
      ?.rpc("is_admin")
      .then(({ data }) => setAdmin(data === true), () => setAdmin(false));
  }, []);
  return admin;
}
