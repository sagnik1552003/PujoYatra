// Chat state for the "Ask Pujo Yatra" assistant: whether the panel is open
// and the messages in the current conversation.
//
// Lives in a Context (the project's established cross-page pattern — see
// RouteContext.jsx; no state library) mounted in App.jsx ABOVE <Routes>, so
// the conversation survives navigating between /explore and /route.
// Deliberately not persisted to localStorage: a conversation is short-lived,
// and nothing here should outlive the tab.
//
// Phase 5 note: each question is answered on its own — the server doesn't
// see earlier messages yet (chat history arrives in Phase 7).
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { postChat } from '../lib/chatApi.js';

const ChatContext = createContext(null);

let nextId = 1;
const newId = () => `m${nextId++}`;

export function ChatProvider({ children }) {
  const [open, setOpen] = useState(false);
  // { id, role: 'user'|'assistant', text, status: 'pending'|'done'|'error', error?, question? }
  const [messages, setMessages] = useState([]);
  const busyRef = useRef(false);

  const updateMessage = (id, patch) => setMessages((ms) => ms.map((m) => (m.id === id ? { ...m, ...patch } : m)));

  // Sends `question` and fills in the assistant message `assistantId`.
  // If the conversation was cleared meanwhile, the update finds no message
  // with that id and is simply dropped.
  const run = useCallback(async (question, assistantId) => {
    busyRef.current = true;
    try {
      const data = await postChat(question);
      updateMessage(assistantId, { status: 'done', text: data.answer, retrieved: data.retrieved });
    } catch (err) {
      updateMessage(assistantId, { status: 'error', error: err.message });
    } finally {
      busyRef.current = false;
    }
  }, []);

  const ask = useCallback(
    (text) => {
      const question = text.trim();
      if (!question || busyRef.current) return;
      const assistantId = newId();
      setMessages((ms) => [
        ...ms,
        { id: newId(), role: 'user', text: question, status: 'done' },
        { id: assistantId, role: 'assistant', text: '', status: 'pending', question },
      ]);
      run(question, assistantId);
    },
    [run]
  );

  const retry = useCallback(
    (assistantId) => {
      if (busyRef.current) return;
      const msg = messages.find((m) => m.id === assistantId);
      if (!msg || msg.status !== 'error') return;
      updateMessage(assistantId, { status: 'pending', error: undefined });
      run(msg.question, assistantId);
    },
    [messages, run]
  );

  const clear = useCallback(() => setMessages([]), []);

  const value = useMemo(
    () => ({
      open,
      setOpen,
      toggle: () => setOpen((o) => !o),
      messages,
      busy: messages.some((m) => m.status === 'pending'),
      ask,
      retry,
      clear,
    }),
    [open, messages, ask, retry, clear]
  );

  return <ChatContext.Provider value={value}>{children}</ChatContext.Provider>;
}

export function useChat() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error('useChat must be used inside <ChatProvider>');
  return ctx;
}
