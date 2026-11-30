// "Ask Pujo Yatra" — the assistant panel. Mounted once in App.jsx (inside
// the router, above <Routes>) so the conversation survives page changes;
// only shown on the two map pages.
//
// Desktop: a floating glass card on the right, below the header, leaving
// the map usable. Mobile: a bottom sheet over a scrim (same pattern as the
// filter and route sheets). Always mounted while on a map page and toggled
// with a class, so the slide transition runs and a half-typed question
// isn't lost when the panel is closed.
import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useChat } from '../../context/ChatContext.jsx';
import ChatMarkdown from './ChatMarkdown.jsx';
import '../../styles.chat.css';

const MAX_CHARS = 500; // mirrors the API's limit (api/_chatCore.js)

// Only questions the assistant can actually answer well today — no "near
// me" or "plan a route" yet; those need Phases 9–11.
const SUGGESTIONS = [
  "Which is Kolkata's oldest Durga Puja?",
  'Tell me about Sovabazar Rajbari',
  'Which pandals recreate famous temples?',
  'Which pujas are connected to Netaji?',
];

const MAP_PAGES = ['/explore', '/route'];

export default function ChatPanel() {
  const { pathname } = useLocation();
  const { open, setOpen, messages, busy, ask, retry, clear } = useChat();
  const [draft, setDraft] = useState('');
  const listRef = useRef(null);
  const inputRef = useRef(null);
  const onMapPage = MAP_PAGES.includes(pathname);

  // Close, and hand focus back to the header button that opened the panel.
  const close = () => {
    setOpen(false);
    const launcher = document.querySelector('.chat-launch-btn');
    if (launcher) launcher.focus();
  };

  // Close when leaving the map pages (the conversation itself is kept).
  useEffect(() => {
    if (!onMapPage && open) setOpen(false);
  }, [onMapPage, open, setOpen]);

  // Focus the input when the panel opens.
  useEffect(() => {
    if (!open) return undefined;
    const id = requestAnimationFrame(() => inputRef.current && inputRef.current.focus());
    return () => cancelAnimationFrame(id);
  }, [open]);

  // Escape closes. (Re-subscribed each render so it always calls the current close.)
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Keep the newest message in view.
  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // Grow the textarea with its content, up to ~4 lines (CSS max-height).
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  if (!onMapPage) return null;

  function submit(text) {
    if (!text.trim() || busy) return;
    ask(text);
    setDraft('');
  }

  const remaining = MAX_CHARS - draft.length;

  return (
    <>
      <div className={`chat-scrim${open ? ' open' : ''}`} onClick={close} aria-hidden="true" />
      <section
        id="chatPanel"
        className={`chat-panel${open ? ' open' : ''}`}
        role="dialog"
        aria-label="Ask Pujo Yatra"
        aria-hidden={!open}
      >
        <div className="chat-head">
          <div className="chat-title">
            <h2>Ask Pujo Yatra</h2>
            <p>Answers from Pujo Yatra's pandal guide</p>
          </div>
          {messages.length > 0 && (
            <button type="button" className="chat-text-btn" onClick={clear} disabled={busy}>
              New chat
            </button>
          )}
          <button type="button" className="chat-icon-btn" onClick={close} aria-label="Close assistant">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
            </svg>
          </button>
        </div>

        <div className="chat-messages" ref={listRef} aria-live="polite" aria-relevant="additions text">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <p className="chat-empty-lead">
                Ask about Kolkata's Durga Puja pandals — their history, what they're known for, or which ones to look up.
              </p>
              <p className="chat-empty-label">Try asking</p>
              <div className="chat-suggestions">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" className="chat-suggestion" onClick={() => submit(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) =>
              m.role === 'user' ? (
                <div key={m.id} className="chat-msg chat-msg-user">
                  {m.text}
                </div>
              ) : (
                <div key={m.id} className={`chat-msg chat-msg-assistant ${m.status}`}>
                  {m.status === 'pending' && (
                    <span className="chat-pending" role="status">
                      <span className="chat-dots" aria-hidden="true">
                        <i />
                        <i />
                        <i />
                      </span>
                      Searching Pujo Yatra…
                    </span>
                  )}
                  {m.status === 'done' && <ChatMarkdown text={m.text} />}
                  {m.status === 'error' && (
                    <div className="chat-error" role="alert">
                      <p>{m.error}</p>
                      <button type="button" className="chat-text-btn" onClick={() => retry(m.id)} disabled={busy}>
                        Try again
                      </button>
                    </div>
                  )}
                </div>
              )
            )
          )}
        </div>

        <form
          className="chat-composer"
          onSubmit={(e) => {
            e.preventDefault();
            submit(draft);
          }}
        >
          <textarea
            ref={inputRef}
            rows={1}
            value={draft}
            maxLength={MAX_CHARS}
            placeholder="Ask about a pandal…"
            aria-label="Your question"
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              // Enter sends; Shift+Enter adds a new line. Skip while an IME
              // (e.g. a Bengali input method) is composing.
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit(draft);
              }
            }}
          />
          <button type="submit" className="chat-send" disabled={busy || !draft.trim()} aria-label="Send question">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
              <path d="M5 12h13M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        </form>
        <p className="chat-foot">
          {remaining < 60 ? `${remaining} characters left · ` : ''}AI answers can be wrong — check the pandal's guide page.
        </p>
      </section>
    </>
  );
}
