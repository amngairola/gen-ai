import { BookOpen, GraduationCap, MessageSquareText, Plus, X } from "lucide-react";

export default function Sidebar({
  open,
  onClose,
  onNewChat,
  chatHistory = [],
  activeChatId,
  onSelectChat,
  userName = "Visitor",
  isGuest,
  isAuthenticated,
  onSignIn,
}) {
  return (
    <aside className={`sidebar ${open ? "sidebar-open" : "sidebar-closed"}`}>
      <div className="sidebar-brand-row">
        <a href="/" className="sidebar-brand" aria-label="Pragya home">
          <span className="brand-mark">P</span>
          <span className="brand-name">Pragya</span>
        </a>
        <button className="icon-button sidebar-close" aria-label="Close sidebar" onClick={onClose}><X size={18} /></button>
      </div>

      <button className="new-chat-button" onClick={() => { onNewChat(); onClose(); }}>
        <Plus size={18} strokeWidth={2.2} />
        <span>New chat</span>
        <span className="shortcut">⌘ K</span>
      </button>

      <div className="sidebar-section-label"><span>Recent</span></div>
      <nav className="chat-list" aria-label="Recent conversations">
        {chatHistory.length === 0 ? (
          <div className="empty-history">
            <MessageSquareText size={17} />
            <span>
              {isAuthenticated
                ? "Your chats will appear here"
                : isGuest
                  ? "Guest chats appear here"
                  : "Sign in or use Guest mode to save chats"}
            </span>
          </div>
        ) : chatHistory.map((chat) => (
          <button
            key={chat.id}
            onClick={() => { onSelectChat(chat.id); onClose(); }}
            className={`chat-history-item ${activeChatId === chat.id ? "active" : ""}`}
            title={chat.title}
          >
            <MessageSquareText size={16} />
            <span>{chat.title || "Untitled chat"}</span>
          </button>
        ))}
      </nav>

      <div className="sidebar-bottom">
        <div className="study-card">
          <div className="study-card-icon"><GraduationCap size={17} /></div>
          <div><strong>Research & Board Prep</strong><span>Web search, memory & UBSE papers.</span></div>
        </div>
        <div className="sidebar-profile">
          <div className="profile-avatar">{userName.slice(0, 1).toUpperCase()}</div>
          <div className="profile-copy">
            <strong>{userName}</strong>
            <span>{isAuthenticated ? "Signed in" : isGuest ? "Guest session" : "Trial mode"}</span>
          </div>
          {!isAuthenticated && (
            <button className="profile-signin" onClick={onSignIn} title="Sign in with Google">
              <BookOpen size={15} />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
