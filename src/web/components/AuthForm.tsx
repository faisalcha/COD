"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiPost } from "@/lib/http";
import { Button, Field, Card } from "./ui";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setErr(""); setLoading(true);
    const payload = Object.fromEntries(new FormData(e.currentTarget).entries());
    const res = await apiPost(`/api/auth/${mode}`, payload);
    setLoading(false);
    if (!res.ok) return setErr(res.error);
    router.push("/dashboard"); router.refresh();
  }

  return (
    <div className="grid-tex flex min-h-screen items-center justify-center p-6">
      <Card className="w-full max-w-md p-8 rise">
        <div className="mb-1 flex items-center gap-2">
          <div className="h-6 w-6 rounded bg-accent" />
          <span className="font-display text-xl font-extrabold">COD Autopilot</span>
        </div>
        <h1 className="mb-6 mt-4 font-display text-2xl font-bold">
          {mode === "login" ? "Sign in" : "Create your account"}
        </h1>
        <form onSubmit={submit} className="space-y-4">
          {mode === "register" && (
            <>
              <Field label="Business name" name="orgName" placeholder="Acme Store" required />
              <Field label="Your name" name="name" placeholder="Faisal" required />
            </>
          )}
          <Field label="Email" name="email" type="email" placeholder="you@store.pk" required />
          <Field label="Password" name="password" type="password" placeholder="••••••••" required minLength={8} />
          {err && <p className="text-sm text-danger">{err}</p>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? "…" : mode === "login" ? "Sign in" : "Create account"}
          </Button>
        </form>
        <p className="mt-5 text-center text-sm text-muted">
          {mode === "login"
            ? <>No account? <a href="/register" className="text-accent">Create one</a></>
            : <>Already have one? <a href="/login" className="text-accent">Sign in</a></>}
        </p>
      </Card>
    </div>
  );
}
