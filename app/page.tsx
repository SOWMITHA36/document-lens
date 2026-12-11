"use client";

import { useEffect, useState, type FormEvent } from "react";

type Doc = { id: string; title: string; version: number; passages: number };
type Account = { email: string };
type Answer = {
  answer: string;
  mode: "excerpt" | "extracted" | "generated" | "insufficient";
  sources: { documentId: string; title: string; version: number; page: number; text: string }[];
};
async function api<T>(route: string, init?: RequestInit): Promise<T> {
  const response = await fetch("/api/" + route, { ...init, cache: "no-store" });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "The workspace could not complete the request.");
  return body;
}
const postJson = (input: object) => ({
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
});

export default function Home() {
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [signup, setSignup] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [accountMessage, setAccountMessage] = useState("");
  const [docs, setDocs] = useState<Doc[]>([]);
  const [replace, setReplace] = useState("");
  const [question, setQuestion] = useState("");
  const [conversation, setConversation] = useState<{ question: string; result: Answer }[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    function readResetLink() {
      const token = new URLSearchParams(window.location.hash.slice(1)).get("reset");
      if (token === null) return false;
      setResetToken(token);
      setSignup(false);
      setForgot(false);
      setAccountMessage("");
      setError("");
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
      setReady(true);
      return true;
    }
    window.addEventListener("hashchange", readResetLink);
    if (!readResetLink()) api<Account>("me").then(async user => {
      const documents = await api<Doc[]>("documents");
      setDocs(documents);
      setEmail(user.email);
    }).catch(() => {}).finally(() => setReady(true));
    return () => window.removeEventListener("hashchange", readResetLink);
  }, []);
  async function run(label: string, operation: () => Promise<void>) {
    setError("");
    setBusy(label);
    try { await operation(); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Something went wrong."); }
    finally { setBusy(""); }
  }
  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    await run("Signing in…", async () => {
      const user = await api<Account>("account/" + (signup ? "signup" : "login"), postJson({
        email: fields.get("email"), password: fields.get("password"),
      }));
      setDocs(await api<Doc[]>("documents"));
      setEmail(user.email);
      setAccountMessage("");
    });
  }
  async function requestReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setAccountMessage("");
    await run("Requesting link…", async () => {
      const result = await api<{ message: string }>("password/request", postJson({ email: fields.get("email") }));
      setAccountMessage(result.message);
    });
  }
  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const password = fields.get("password");
    if (password !== fields.get("confirm")) {
      setError("The passwords do not match.");
      return;
    }
    await run("Changing password…", async () => {
      const result = await api<{ message: string }>("password/reset", postJson({ token: resetToken, password }));
      form.reset();
      setShowPassword(false);
      setResetToken(null);
      setForgot(false);
      setEmail(null);
      setDocs([]);
      setConversation([]);
      setQuestion("");
      setReplace("");
      setAccountMessage(result.message);
    });
  }
  function showSignIn() {
    setSignup(false);
    setForgot(false);
    setResetToken(null);
    setShowPassword(false);
    setError("");
    setAccountMessage("");
  }
  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    await run("Reading document…", async () => {
      const updated = await api<Doc>("documents" + (replace ? "/" + replace : ""), { method: "POST", body: fields });
      setDocs(current => [...current.filter(item => item.id !== updated.id), updated]);
      if (replace) setConversation([]);
      setReplace("");
      form.reset();
    });
  }
  async function remove(doc: Doc) {
    if (!window.confirm("Delete " + doc.title + " from your library?")) return;
    await run("Deleting…", async () => {
      await api("documents/" + doc.id, { method: "DELETE" });
      setDocs(current => current.filter(item => item.id !== doc.id));
      if (replace === doc.id) setReplace("");
      setConversation([]);
    });
  }
  async function ask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const prompt = question.trim();
    if (!prompt) return;
    await run("Finding evidence…", async () => {
      const result = await api<Answer>("chat", postJson({ question: prompt }));
      setConversation(current => [...current, { question: prompt, result }]);
      setQuestion("");
    });
  }
  async function logout() {
    await run("Signing out…", async () => {
      await api("logout", { method: "POST" });
      setConversation([]);
      setQuestion("");
      setReplace("");
      setDocs([]);
      setEmail(null);
      setSignup(false);
      setShowPassword(false);
    });
  }
  return (
    <div className="mx-auto max-w-6xl px-5">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-emerald-950/15 py-5">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-950 font-serif text-2xl text-lime-200">D</span>
          <span className="text-lg font-semibold tracking-tight">Document Lens</span>
        </div>
        {email && resetToken === null && <details className="relative text-sm">
          <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl border border-emerald-950/15 bg-white px-3 py-2 font-medium focus-visible:outline-emerald-800">
            <span className="grid h-7 w-7 place-items-center rounded-full bg-emerald-900 text-xs uppercase text-white" aria-hidden="true">{email[0]}</span>
            <span>Account</span><span aria-hidden="true">▾</span>
          </summary>
          <div className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-emerald-950/10 bg-white p-2 shadow-lg">
            <p className="break-all border-b border-emerald-950/10 px-3 py-2 text-slate-600">{email}</p>
            <button className="block w-full rounded-lg px-3 py-2 text-left text-red-800 hover:bg-red-50" disabled={!!busy} onClick={logout}>Sign out</button>
          </div>
        </details>}
      </header>
      <main className="py-10">
        {email && resetToken === null && error && <p role="alert" className="mb-5 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {busy && <p role="status" className="mb-4 text-sm text-emerald-800">{busy}</p>}
        {!ready ? <p role="status">Opening workspace…</p> : !email || resetToken !== null ? (
          <div className="grid items-center gap-8 lg:grid-cols-[1.2fr_1fr] lg:py-12">
            <div className="rounded-3xl bg-emerald-950 px-8 py-14 text-white md:p-14">
              <h1 className="max-w-lg font-serif text-5xl leading-tight md:text-6xl">Chat with your documents</h1>
              <p className="mt-5 max-w-sm text-base leading-relaxed text-emerald-100">Upload your files, ask a question, and check the source passage.</p>
            </div>
            <section className="card mx-auto w-full max-w-md">
              <h2 className="mb-5 font-serif text-3xl">{resetToken !== null ? "Set a new password" : forgot ? "Reset your password" : signup ? "Create an account" : "Sign in"}</h2>
              {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
              {accountMessage && <p role="status" className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm">{accountMessage}</p>}
              {resetToken !== null ? (
                <form key="reset-password" className="space-y-4" onSubmit={resetPassword}>
                  <label className="block text-sm font-medium">New password
                    <input className="entry mt-1" name="password" type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
                  </label>
                  <label className="block text-sm font-medium">Confirm new password
                    <input className="entry mt-1" name="confirm" type="password" minLength={8} maxLength={128} autoComplete="new-password" required />
                  </label>
                  <button className="action w-full" disabled={!!busy}>Change password</button>
                </form>
              ) : forgot ? (
                <form key="request-reset" className="space-y-4" onSubmit={requestReset}>
                  <label className="block text-sm font-medium">Account email
                    <input className="entry mt-1" name="email" type="email" autoComplete="email" required />
                  </label>
                  <button className="action w-full" disabled={!!busy}>Send reset link</button>
                </form>
              ) : <form key={signup ? "signup" : "signin"} className="space-y-4" onSubmit={authenticate}>
                <label className="block text-sm font-medium">Email<input className="entry mt-1" name="email" type="email" autoComplete="email" required /></label>
                <div>
                  <label className="block text-sm font-medium" htmlFor="account-password">Password</label>
                  <div className="relative mt-1">
                    <input id="account-password" className="entry pr-12" name="password" type={showPassword ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined} maxLength={128} required />
                    <button type="button" className="absolute inset-y-1 right-1 grid w-10 place-items-center rounded-lg text-emerald-900 hover:bg-emerald-50 focus-visible:outline-emerald-800"
                      aria-label={showPassword ? "Hide password" : "Show password"} aria-controls="account-password"
                      onClick={() => setShowPassword(value => !value)}>
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M2 12s3.6-6 10-6 10 6 10 6-3.6 6-10 6-10-6-10-6Z" /><circle cx="12" cy="12" r="2.5" />
                        {showPassword && <path d="m4 4 16 16" />}
                      </svg>
                    </button>
                  </div>
                </div>
                <button className="action w-full" disabled={!!busy}>{signup ? "Create account" : "Sign in"}</button>
              </form>}
              {resetToken !== null || forgot ? (
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                  <button className="text-sm underline" disabled={!!busy} onClick={showSignIn}>Back to sign in</button>
                  {resetToken !== null && <button className="text-sm underline" disabled={!!busy} onClick={() => {
                    showSignIn();
                    setForgot(true);
                  }}>Request a new link</button>}
                </div>
              ) : <div className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
                <button className="text-sm underline" disabled={!!busy} onClick={() => { setSignup(!signup); setShowPassword(false); setError(""); setAccountMessage(""); }}>
                {signup ? "Already registered? Sign in" : "New here? Create an account"}
                </button>
                {!signup && <button className="text-sm underline" disabled={!!busy} onClick={() => {
                  setForgot(true);
                  setShowPassword(false);
                  setError("");
                  setAccountMessage("");
                }}>Forgot password?</button>}
              </div>}
            </section>
          </div>
        ) : (
          <div className="grid items-start gap-6 md:grid-cols-[19rem_minmax(0,1fr)]">
            <aside className="card">
              <h2 className="font-serif text-2xl">Your library</h2>
              <form onSubmit={upload} className="mt-4 space-y-3">
                <label className="block text-sm font-semibold">{replace ? "Replacement file" : "Add a document"}
                  <input className="mt-2 block w-full text-xs file:mr-2 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:text-emerald-900"
                    type="file" name="file" accept=".pdf,.txt,.md" required />
                </label>
                <p className="text-xs text-slate-600">PDF, TXT, or Markdown · up to 8 MB</p>
                <div className="flex items-center gap-3">
                  <button className="action" disabled={!!busy}>{replace ? "Replace file" : "Upload"}</button>
                  {replace && <button type="button" className="text-sm underline" onClick={() => setReplace("")}>Cancel</button>}
                </div>
              </form>
              <ul className="mt-5 divide-y divide-emerald-950/10 border-t border-emerald-950/10">
                {docs.map(doc => <li key={doc.id} className="py-3">
                  <p className="break-words text-sm font-semibold">{doc.title}</p>
                  <p className="text-xs text-slate-600">Version {doc.version} · {doc.passages} passages</p>
                  <div className="mt-2 flex gap-3 text-xs">
                    <button className="underline" aria-pressed={replace === doc.id} disabled={!!busy} onClick={() => setReplace(doc.id)}>Replace</button>
                    <button className="text-red-800 underline" disabled={!!busy} onClick={() => remove(doc)}>Delete</button>
                  </div>
                </li>)}
              </ul>
            </aside>
            <section className="card min-h-96">
              <h1 className="font-serif text-3xl">Ask your library</h1>
              {!conversation.length && <p className="mt-3 text-sm text-slate-600">
                {docs.length ? "Ask a question about your uploaded documents." : "Upload a document to start asking questions."}
              </p>}
              <div className="space-y-5" aria-live="polite">
                {conversation.map(({ question, result }, index) => <article key={index} className="mt-5 rounded-xl bg-emerald-50/70 p-4">
                  <h2 className="break-words font-semibold">{question}</h2>
                  {result.mode === "excerpt" && <p className="mt-3 text-xs font-semibold uppercase tracking-wide">Closest passage</p>}
                  <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-relaxed">{result.answer}</p>
                  {result.sources.map((source, i) => <details key={i} className="mt-3 rounded-lg border border-emerald-950/10 bg-white p-3 text-sm">
                    <summary className="cursor-pointer break-words font-medium">{source.title} · v{source.version}{source.page > 0 && " · page " + source.page}</summary>
                    <p className="mt-2 whitespace-pre-wrap break-words leading-relaxed text-slate-700">{source.text}</p>
                  </details>)}
                </article>)}
              </div>
              <form onSubmit={ask} className="mt-6 flex flex-col gap-2 sm:flex-row">
                <input aria-label="Question" className="entry min-w-0" value={question} onChange={event => setQuestion(event.target.value)}
                  placeholder="What would you like to know?" maxLength={1000} required disabled={!docs.length || !!busy} />
                <button className="action" disabled={!docs.length || !!busy || !question.trim()}>Ask</button>
              </form>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
