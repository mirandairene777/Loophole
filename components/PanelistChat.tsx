"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { ChevronDown, MessagesSquare, Send } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { boundedText, isRecord, maxChatMessages, maxMessageLength, maxReplyLength, personas, type ChatMessage, type Persona } from "@/lib/ai";
import { MotionButton } from "./ui/motion-primitives";
import { usePrefersReducedMotion } from "./ui/use-prefers-reduced-motion";

export default function PanelistChat({ systemId, enabled }: { systemId: string; enabled: boolean }) {
  const [persona, setPersona] = useState<Persona>(personas[0]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const transcript = useRef<HTMLDivElement>(null);
  const quickPrompt = "What would break my system?";
  const reduced = usePrefersReducedMotion();

  useEffect(() => {
    const log = transcript.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages, busy]);

  async function send(text: string) {
    const content = boundedText(text, maxMessageLength);
    if (!content || !enabled || busy) return;
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setError("");
    setBusy(true);

    try {
      const response = await fetch("/api/ai/panelist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemId, persona, messages: next.slice(-maxChatMessages) }),
      });
      const data: unknown = await response.json();
      if (!response.ok) {
        throw new Error(isRecord(data) && typeof data.error === "string" ? data.error : "The simulator couldn't respond.");
      }
      const reply = isRecord(data) && boundedText(data.reply, maxReplyLength);
      if (!reply) throw new Error("The reply was incomplete. Try again.");
      setMessages([...next, { role: "assistant", content: reply }]);
    } catch (failure) {
      setMessages(messages);
      setDraft(content);
      setError(failure instanceof Error ? failure.message : "The simulator couldn't respond. Try again.");
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(draft);
  }

  return (
    <details className="panel detail-body panelist" aria-labelledby="panelist-heading">
      <summary>
        <h2 id="panelist-heading"><MessagesSquare size={21} aria-hidden="true" />Mock Defense / Client Simulator</h2>
        <ChevronDown size={18} aria-hidden="true" />
      </summary>
      {!enabled ? <p className="notice">The simulator is unavailable until Gemini is configured.</p> : (
        <>
          <div className="panelist-settings fields">
            <label>Persona<select value={persona} disabled={busy} onChange={(event) => {
              const next = personas.find((value) => value === event.target.value);
              if (!next) return;
              setPersona(next);
              setMessages([]);
              setError("");
            }}>
              {personas.map((option) => <option key={option}>{option}</option>)}
            </select></label>
          </div>
          <p className="ai-note">Practice with the AI Stress-Tester using the project’s public description. Chat turns are sent to Gemini.</p>
          {!!messages.length && <div className="chat-log" ref={transcript} role="log" aria-label="Practice conversation">
            <AnimatePresence initial={false}>
              {messages.map((message, index) => (
                <motion.div key={index} className={"chat-message motion-reveal chat-" + message.role}
                  initial={reduced ? false : { opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }} transition={{ duration: reduced ? 0 : 0.24, ease: "easeOut" }}>
                  <strong>{message.role === "user" ? "You" : persona}</strong>
                  <p className="preserve">{message.content}</p>
                </motion.div>
              ))}
              {busy && <motion.div className="chat-message chat-assistant chat-typing" aria-hidden="true" key="typing"
                initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }}
                exit={reduced ? undefined : { opacity: 0 }} transition={{ duration: reduced ? 0 : 0.15 }}>
                <span /><span /><span />
              </motion.div>}
            </AnimatePresence>
          </div>}
          {messages.length === 0 && <MotionButton type="button" className="button secondary" disabled={busy} onClick={() => void send(quickPrompt)}>{quickPrompt}</MotionButton>}
          <form className="fields chat-form" onSubmit={submit}>
            <label>Your message<textarea value={draft} rows={3} maxLength={maxMessageLength} readOnly={busy}
              onChange={(event) => setDraft(event.target.value)} placeholder="Ask a question or practice your defense answer" required /></label>
            <MotionButton type="submit" className="button primary" disabled={busy || !draft.trim()}>
              <Send size={15} aria-hidden="true" />{busy ? "Waiting for reply…" : "Send"}
            </MotionButton>
          </form>
          {busy && <p className="sr-only" role="status">The simulator is drafting a reply.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}
    </details>
  );
}
