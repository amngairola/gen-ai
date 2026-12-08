import { useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Check, Copy, ExternalLink, Globe, GraduationCap, History } from "lucide-react";

export default function Message({ message }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const sources = message.sources || message.metadata?.sources || [];
  const context = message.boardContext || message.metadata?.studyContext;
  const dateResolved = message.dateResolved || message.metadata?.dateResolved;
  const intent = message.intent || message.metadata?.intent;
  const hasWebSources = sources.some((s) => !s.sourceType && s.url && !s.url.startsWith("#"));
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message.content || "");
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch { /* Clipboard access may be unavailable in non-secure contexts. */ }
  };

  return (
    <article className={`message-row ${isUser ? "message-user" : "message-assistant"}`}>
      {!isUser && <div className="assistant-mark">P</div>}
      <div className="message-body">
        {(context || dateResolved || hasWebSources) && (
          <div className="message-context">
            {context && (
              <>
                <GraduationCap size={13} />
                <span>
                  Class {context.classLevel}
                  {context.subject ? ` · ${context.subject}` : ""}
                  {context.language && context.language !== "Auto" ? ` · ${context.language}` : ""}
                </span>
              </>
            )}
            {!isUser && dateResolved && (
              <span className="source-badge" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <History size={11} /> History: {dateResolved}
              </span>
            )}
            {!isUser && (hasWebSources || intent === "CURRENT_INFO") && sources.length > 0 && (
              <span className="source-badge" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                <Globe size={11} /> Web verified
              </span>
            )}
          </div>
        )}
        {isUser ? (
          <div className="user-bubble">
            {message.image && <img className="question-image" src={message.image} alt="Uploaded question" />}
            {message.content}
          </div>
        ) : (
          <div className={`assistant-answer ${message.error ? "answer-error" : ""}`}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                a: (props) => <a href={props.href} target="_blank" rel="noopener noreferrer">{props.children}</a>,
              }}
            >
              {message.content || ""}
            </ReactMarkdown>
            {sources.length > 0 && (
              <div className="source-list">
                <span className="source-heading">Sources</span>
                {sources.map((source, index) => (
                  <a key={`${source.url}-${index}`} href={source.url} target="_blank" rel="noopener noreferrer" className="source-link">
                    <span>{source.title || source.subject || source.url}</span>
                    {source.sourceType && <small className="source-badge">{source.sourceType === "official" ? "UBSE official" : source.verifiedAgainstUbse ? "Mirror · checked" : "Mirror · unverified"}</small>}
                    {!source.sourceType && source.publishedDate && <small className="source-badge">{String(source.publishedDate).slice(0, 10)}</small>}
                    <ExternalLink size={13} />
                  </a>
                ))}
              </div>
            )}
            <button className="copy-answer" onClick={copy} title="Copy answer">{copied ? <Check size={14} /> : <Copy size={14} />}<span>{copied ? "Copied" : "Copy"}</span></button>
          </div>
        )}
      </div>
    </article>
  );
}
