"use client";

import { useEffect, useState } from "react";
import { OptOut, optOutToken } from "@/components/opt-out";

export default function SairPage() {
  const [token, setToken] = useState<string | null>(null);
  useEffect(() => queueMicrotask(() => setToken(optOutToken() ?? "")), []);
  if (token === null) return null;
  return <OptOut token={token} />;
}
