"use client";
import { useEffect, useState } from "react";
import { greetingPrefix } from "@/lib/dashboard";

export default function Greeting({ name }: { name: string }) {
  const [prefix, setPrefix] = useState<string | null>(null);
  useEffect(() => {
    setPrefix(greetingPrefix(new Date().getHours()));
  }, []);
  return <>{prefix ? `${prefix}, ${name}` : `Hello, ${name}`}</>;
}
