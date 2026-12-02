import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

export default function Message({ message }) {
  const isUser = message.role === "user";
  const sources = message.sources || message.metadata?.sources || [];
  const dateResolved = message.dateResolved || message.metadata?.dateResolved;

  return (
    <div className="w-full py-5">
      <div className="mx-auto flex max-w-3xl gap-4 px-4">
        <div
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
            isUser ? "bg-purple-600" : "bg-emerald-600"
          }`}
        >
          {isUser ? "A" : "P"}
        </div>

        <div className="min-w-0 flex-1 pt-1">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold">
              {isUser ? "You" : "Pragya"}
            </span>

            {dateResolved && (
              <span className="rounded-md bg-blue-900/40 px-2 py-0.5 text-xs font-medium text-blue-300 border border-blue-800/50">
                Context: {dateResolved}
              </span>
            )}

            {sources.length > 0 && (
              <span className="rounded-md bg-emerald-900/40 px-2 py-0.5 text-xs font-medium text-emerald-300 border border-emerald-800/50">
                Web Verified
              </span>
            )}
          </div>

          <div className="text-[15px] leading-7 text-gray-200 break-words">
            {isUser ? (
              <div className="whitespace-pre-wrap">{message.content}</div>
            ) : (
              <div
                className="prose prose-invert max-w-none
                prose-p:my-3
                prose-headings:font-semibold
                prose-headings:text-white
                prose-strong:text-white
                prose-a:text-blue-400 hover:prose-a:underline
                prose-code:text-emerald-300
                prose-pre:bg-[#171717]
                prose-pre:border prose-pre:border-gray-700
                prose-th:border prose-th:border-gray-600
                prose-td:border prose-td:border-gray-700
                prose-th:px-3 prose-th:py-2
                prose-td:px-3 prose-td:py-2
                prose-table:text-sm
                prose-li:my-1"
              >
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    a: (props) => {
                      const anchorProps = { ...props };
                      delete anchorProps.node;
                      return (
                        <a
                          {...anchorProps}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-blue-400 underline hover:text-blue-300 font-medium"
                        />
                      );
                    },
                  }}
                >
                  {message.content || ""}
                </ReactMarkdown>
              </div>
            )}
          </div>

          {/* Sources Section */}
          {!isUser && sources && sources.length > 0 && (
            <div className="mt-4 rounded-xl border border-white/10 bg-[#1c1c1c] p-3">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-gray-400">
                Verified Sources
              </p>
              <div className="flex flex-wrap gap-2">
                {sources.map((s, idx) => (
                  <a
                    key={idx}
                    href={s.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 text-xs text-blue-400 hover:bg-white/10 hover:text-blue-300 transition"
                    title={s.title}
                  >
                    <span className="truncate max-w-[220px]">{s.title || s.url}</span>
                    {s.publishedDate && (
                      <span className="text-[10px] text-gray-500">
                        ({s.publishedDate.slice(0, 10)})
                      </span>
                    )}
                  </a>
                ))}
              </div>
            </div>
          )}

          {!isUser && (
            <div className="mt-4 flex gap-4 text-gray-400">
              <button
                title="Copy response"
                onClick={() => navigator.clipboard?.writeText(message.content)}
                className="hover:text-white text-xs"
              >
                Copy
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
