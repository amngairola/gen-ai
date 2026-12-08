import { useRef, useState } from "react";
import { ArrowUp, ImagePlus, X } from "lucide-react";

const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

export default function ChatInput({ onSend, loading }) {
  const [input, setInput] = useState("");
  const [attachment, setAttachment] = useState(null);
  const [fileError, setFileError] = useState("");
  const fileInput = useRef(null);
  const textarea = useRef(null);

  const chooseImage = (file) => {
    setFileError("");
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setFileError("Choose an image file such as JPG or PNG.");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setFileError("Image must be 6 MB or smaller.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || "");
      setAttachment({
        name: file.name,
        preview: dataUrl,
        base64: dataUrl.split(",")[1] || "",
        mimeType: file.type,
      });
    };
    reader.onerror = () => setFileError("This image could not be opened. Try another file.");
    reader.readAsDataURL(file);
  };

  const handleSubmit = () => {
    if ((!input.trim() && !attachment) || loading) return;
    onSend(input, attachment);
    setInput("");
    setAttachment(null);
    setFileError("");
    if (textarea.current) textarea.current.style.height = "auto";
    if (fileInput.current) fileInput.current.value = "";
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="composer-wrap">
      <div className="composer-shell">
        {attachment && (
          <div className="attachment-preview">
            <img src={attachment.preview} alt="Question attachment preview" />
            <span>{attachment.name}</span>
            <button className="remove-attachment" aria-label="Remove image" onClick={() => { setAttachment(null); if (fileInput.current) fileInput.current.value = ""; }}><X size={14} /></button>
          </div>
        )}
        <textarea
          ref={textarea}
          value={input}
          onChange={(event) => {
            setInput(event.target.value);
            event.target.style.height = "auto";
            event.target.style.height = `${Math.min(event.target.scrollHeight, 180)}px`;
          }}
          onKeyDown={handleKeyDown}
          placeholder={loading ? "Working through your question…" : "Ask a question or upload a photo"}
          disabled={loading}
          rows={1}
          aria-label="Message Pragya"
        />
        <div className="composer-actions">
          <div className="composer-tools">
            <input ref={fileInput} type="file" accept="image/*" className="visually-hidden" onChange={(event) => chooseImage(event.target.files?.[0])} />
            <button className="tool-button" onClick={() => fileInput.current?.click()} disabled={loading} aria-label="Upload question image" title="Upload a question image"><ImagePlus size={18} /><span>Image</span></button>
          </div>
          <button className="send-button" onClick={handleSubmit} disabled={(!input.trim() && !attachment) || loading} aria-label="Send message">
            <ArrowUp size={19} />
          </button>
        </div>
      </div>
      {fileError && <p className="composer-error" role="alert">{fileError}</p>}
      <p className="composer-disclaimer">Pragya can make mistakes. Check important answers against your textbook and board papers.</p>
    </div>
  );
}
