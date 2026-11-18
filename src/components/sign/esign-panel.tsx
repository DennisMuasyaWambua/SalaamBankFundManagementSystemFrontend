"use client";

import { useEffect, useRef, useState } from "react";

type Mode = "draw" | "type";

interface ESignPanelProps {
  documentKey: string;
  documentLabel: string;
  /** Unused now; kept so callers don't break. */
  reportTargetId?: string;
  /** Extra query params for the email request, e.g. { client: "abc123" }. */
  scopeQuery?: Record<string, string>;
}

interface SignaturePayload {
  document: string;
  signer_name: string;
  signature_image: string; // PNG data URL
  signed_at: string; // ISO timestamp
}

const INK = "#1F3B36";
const SCRIPT_FONT = '"Snell Roundhand","Brush Script MT","Segoe Script",cursive';

/**
 * TODO: wire this to the Go backend. Right now it stores nothing, so the
 * signature only exists on screen.
 */
async function saveSignature(_payload: SignaturePayload): Promise<void> {
  return Promise.resolve();
}

async function describeFailedResponse(res: Response): Promise<string> {
  let body = "";
  try {
    body = (await res.text()).trim();
  } catch {
    // ignore
  }
  // The service answers a failure as { "message": "..." }, and that sentence
  // is written for whoever is reading it — show it rather than the envelope
  // it arrived in.
  if (body.startsWith("{")) {
    try {
      const parsed = JSON.parse(body) as { message?: string };
      if (parsed.message) return parsed.message;
    } catch {
      // Not the shape we hoped for; fall back to the raw body below.
    }
  }
  return body ? `${res.status} ${res.statusText}: ${body.slice(0, 200)}` : `${res.status} ${res.statusText}`;
}

/**
 * The report kinds the service can build a document for and email. The rest
 * can still be signed, printed and downloaded — there is no statement
 * builder behind them yet, so offering to email one would only fail.
 */
const EMAILABLE_DOCUMENTS = new Set(["portfolios"]);

function withQuery(path: string, query?: Record<string, string>): string {
  if (!query || Object.keys(query).length === 0) return path;
  return `${path}?${new URLSearchParams(query).toString()}`;
}

export function ESignPanel({ documentKey, documentLabel, scopeQuery }: ESignPanelProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);

  const [mode, setMode] = useState<Mode>("draw");
  const [name, setName] = useState("");
  const [hasInk, setHasInk] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ name: string; at: string; image: string } | null>(null);
  const [recipientEmail, setRecipientEmail] = useState("");
  const [emailStatus, setEmailStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [emailError, setEmailError] = useState<string | null>(null);

  // Size the canvas for sharp lines on high-DPI screens.
  useEffect(() => {
    if (mode !== "draw") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = INK;
    setHasInk(false);
  }, [mode]);

  function point(event: React.PointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function startStroke(event: React.PointerEvent<HTMLCanvasElement>) {
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawing.current = true;
    const { x, y } = point(event);
    ctx.beginPath();
    ctx.moveTo(x, y);
  }

  function continueStroke(event: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current) return;
    const ctx = event.currentTarget.getContext("2d");
    if (!ctx) return;
    const { x, y } = point(event);
    ctx.lineTo(x, y);
    ctx.stroke();
    setHasInk(true);
  }

  function endStroke() {
    drawing.current = false;
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    setHasInk(false);
  }

  function typedSignatureImage(): string {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 160;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = INK;
    ctx.font = `64px ${SCRIPT_FONT}`;
    ctx.textBaseline = "middle";
    ctx.fillText(name.trim(), 20, 80, 560);
    return canvas.toDataURL("image/png");
  }

  const canSign =
    agreed && name.trim().length > 1 && (mode === "type" || hasInk) && !saving;

  async function handleSign() {
    setError(null);
    setSaving(true);
    try {
      const image =
        mode === "draw" ? canvasRef.current!.toDataURL("image/png") : typedSignatureImage();
      const signedAt = new Date().toISOString();
      await saveSignature({
        document: documentKey,
        signer_name: name.trim(),
        signature_image: image,
        signed_at: signedAt,
      });
      setDone({ name: name.trim(), at: signedAt, image });
      setEmailStatus("idle");
    } catch {
      setError("The signature could not be saved. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleEmailCopy() {
    if (!done) return;
    const recipient = recipientEmail.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      setEmailError("Enter a valid email address.");
      setEmailStatus("error");
      return;
    }
    setEmailStatus("sending");
    setEmailError(null);
    try {
      const res = await fetch(withQuery(`/api/proxy/reports/${documentKey}/email`, scopeQuery), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient_email: recipient,
          signer_name: done.name,
          signed_at: done.at,
        }),
      });
      if (!res.ok) throw new Error(await describeFailedResponse(res));
      setEmailStatus("sent");
    } catch (err) {
      console.error("ESignPanel: email failed", err);
      setEmailError(err instanceof Error ? err.message : "Unknown error");
      setEmailStatus("error");
    }
  }

  if (done) {
    return (
      <div className="text-center">
        <div className="mb-3 inline-block rounded-full bg-green-50 px-3 py-1 text-[13px] font-medium text-green-700">
          Signed
        </div>
        <p className="mt-0 mb-3">
          <strong>{documentLabel}</strong> was signed by <strong>{done.name}</strong> on{" "}
          {new Date(done.at).toLocaleString()}.
        </p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={done.image}
          alt="Captured signature"
          className="mx-auto max-h-24 rounded-md border border-line bg-white p-2"
        />

        <div className="mt-5 flex flex-col items-center gap-3 print:hidden">
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" className="btn-primary" onClick={() => window.print()}>
              Download PDF
            </button>
          </div>

          {EMAILABLE_DOCUMENTS.has(documentKey) ? (
            <>
              <div className="flex w-full max-w-sm flex-wrap items-center justify-center gap-2">
                <label htmlFor="recipient-email" className="sr-only">
                  Recipient email
                </label>
                <input
                  id="recipient-email"
                  type="email"
                  value={recipientEmail}
                  onChange={(event) => setRecipientEmail(event.target.value)}
                  placeholder="Send a copy to…"
                  className="min-w-0 flex-1 rounded-md border border-line bg-white px-3 py-2 text-[13px]"
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={handleEmailCopy}
                  disabled={emailStatus === "sending"}
                >
                  {emailStatus === "sending" ? "Sending…" : "Email a copy"}
                </button>
              </div>

              {emailStatus === "sent" ? (
                <p className="text-[13px] text-green-700">Sent to {recipientEmail.trim()}.</p>
              ) : null}
              {emailStatus === "error" ? (
                <p className="text-[13px] text-red-600">
                  Could not send. {emailError ?? "Try again."}
                </p>
              ) : null}
            </>
          ) : (
            <p className="muted mt-0 text-[13px]">
              This report can be signed, printed and saved as a PDF. Emailing a copy is available on
              the Portfolio Statement.
            </p>
          )}

          <button
            type="button"
            className="text-[13px] text-gray-500 underline underline-offset-2 hover:text-gray-700"
            onClick={() => setDone(null)}
          >
            Sign again
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-xl print:hidden">
      <p className="muted mt-0 mb-4">
        By signing you authorise <strong>{documentLabel}</strong>. Your signature, name and the
        time of signing are recorded against this document.
      </p>

      <label className="mb-1 block text-[13px] font-medium" htmlFor="signer-name">
        Full name
      </label>
      <input
        id="signer-name"
        name="signerName"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="Type your full name"
        className="mb-4 w-full rounded-md border border-line bg-white px-3 py-2"
      />

      <div className="mb-2 flex gap-2">
        {(["draw", "type"] as Mode[]).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setMode(option)}
            className={`rounded-md border px-3 py-1.5 text-[13px] ${
              mode === option ? "border-gold bg-bg font-medium" : "border-line bg-white"
            }`}
          >
            {option === "draw" ? "Draw" : "Type"}
          </button>
        ))}
      </div>

      {mode === "draw" ? (
        <div className="relative">
          <canvas
            ref={canvasRef}
            onPointerDown={startStroke}
            onPointerMove={continueStroke}
            onPointerUp={endStroke}
            onPointerLeave={endStroke}
            className="h-40 w-full rounded-md border border-dashed border-line bg-white"
            style={{ touchAction: "none", cursor: "crosshair" }}
          />
          {!hasInk ? (
            <span className="pointer-events-none absolute inset-0 grid place-items-center text-[13px] text-gray-400">
              Sign here with your mouse, finger or stylus
            </span>
          ) : null}
          <button
            type="button"
            onClick={clearCanvas}
            className="absolute right-2 top-2 rounded border border-line bg-white px-2 py-0.5 text-[12px]"
          >
            Clear
          </button>
        </div>
      ) : (
        <div
          className="grid h-40 place-items-center rounded-md border border-dashed border-line bg-white px-4 text-center text-[40px]"
          style={{ fontFamily: SCRIPT_FONT, color: INK }}
        >
          {name.trim() || <span className="text-[14px] text-gray-400">Your typed name appears here</span>}
        </div>
      )}

      <label className="mt-4 flex items-start gap-2 text-[13px]">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          className="mt-0.5"
        />
        <span>I confirm this is my signature and I authorise this document.</span>
      </label>

      {error ? <p className="mt-3 text-[13px] text-red-600">{error}</p> : null}

      <button
        type="button"
        onClick={handleSign}
        disabled={!canSign}
        className="btn-primary mt-4 w-full disabled:cursor-not-allowed disabled:opacity-50"
      >
        {saving ? "Signing…" : "Sign document"}
      </button>
    </div>
  );
}