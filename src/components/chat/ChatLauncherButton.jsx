// Header button that opens/closes the assistant. Reuses the header's
// existing .theme-btn chip styling so it sits in the same row as the
// route-planner and theme buttons on both map pages.
import { useChat } from '../../context/ChatContext.jsx';

export default function ChatLauncherButton() {
  const { open, toggle } = useChat();
  return (
    <button
      type="button"
      className={`theme-btn chat-launch-btn${open ? ' active' : ''}`}
      aria-label={open ? 'Close Ask Pujo Yatra' : 'Ask Pujo Yatra'}
      title="Ask Pujo Yatra"
      aria-expanded={open}
      aria-controls="chatPanel"
      onClick={toggle}
    >
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z" strokeLinejoin="round" />
        <path d="M12 8.2l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z" fill="currentColor" stroke="none" />
      </svg>
    </button>
  );
}
