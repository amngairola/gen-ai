import { useEffect, useRef } from "react";
import Message from "./Message.jsx";
import WelcomeScreen from "./WelcomeScreen.jsx";
import ChatInput from "./ChatInput.jsx";

export default function ChatWindow({ messages, onSend, loading, loadingHistory, boardContext, setBoardContext }) {
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [messages, loading]);

  return (
    <div className="chat-stage">
      {loadingHistory ? (
        <div className="conversation-loading"><span className="loading-dot" /> Loading your conversation…</div>
      ) : messages.length === 0 ? (
        <WelcomeScreen onSelect={onSend} boardContext={boardContext} setBoardContext={setBoardContext} />
      ) : (
        <div className="message-scroll" ref={scrollRef}>
          <div className="message-column">
            {messages.map((message) => <Message key={message.id} message={message} />)}
            {loading && <div className="assistant-thinking"><span /><span /><span /><em>Thinking through it</em></div>}
          </div>
        </div>
      )}
      <ChatInput onSend={onSend} loading={loading || loadingHistory} />
    </div>
  );
}
