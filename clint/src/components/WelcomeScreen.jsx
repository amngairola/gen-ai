import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  ChevronDown,
  FileText,
  GitCompare,
  Globe,
  GraduationCap,
  History,
  Languages,
  MessageCircle,
  Sparkles,
} from "lucide-react";

const subjects10 = ["Hindi", "English", "Mathematics", "Science", "Social Science", "Sanskrit", "Other"];
const subjects12 = ["Physics", "Chemistry", "Biology", "Mathematics", "English", "Hindi", "Accountancy", "Business Studies", "Economics", "History", "Geography", "Political Science", "Other"];

const capabilitySuggestions = [
  {
    title: "Ask Anything",
    description: "Ask questions and get AI-powered answers.",
    prompt: "Explain how async/await works in JavaScript with a practical example.",
    icon: MessageCircle,
  },
  {
    title: "Search the Web",
    description: "Find current information using web research.",
    prompt: "What are the latest Node.js LTS release highlights right now?",
    icon: Globe,
  },
  {
    title: "Explore Past Conversations",
    description: "Retrieve information from previous discussions.",
    prompt: "What did we discuss in our earlier conversations?",
    icon: History,
  },
  {
    title: "Compare Information",
    description: "Compare previously discussed information with current findings.",
    prompt: "Check what we discussed earlier about Postgres hosting and tell me if any pricing changed today.",
    icon: GitCompare,
  },
  {
    title: "Ask Your Documents",
    description: "Query indexed knowledge documents or upload a problem photo.",
    prompt: "What key topics are covered in the indexed document?",
    icon: FileText,
  },
  {
    title: "Study with Pragya",
    description: "Explore UBSE study materials and previous question papers.",
    prompt: "Give me a previous-year question for my selected subject.",
    icon: GraduationCap,
    opensStudy: true,
  },
];

export default function WelcomeScreen({ onSelect, boardContext, setBoardContext }) {
  const [studyOpen, setStudyOpen] = useState(Boolean(boardContext.subject));
  const subjects = useMemo(
    () => (boardContext.classLevel === "10" ? subjects10 : subjects12),
    [boardContext.classLevel]
  );
  const setField = (field, value) => setBoardContext((current) => ({ ...current, [field]: value }));

  return (
    <div className="welcome-scroll">
      <section className="welcome-content">
        <div className="welcome-eyebrow">
          <span className="eyebrow-icon"><Sparkles size={15} /></span>
          Conversational research, memory &amp; study assistant
        </div>
        <h1>What can I help you <span>explore?</span></h1>
        <p className="welcome-subtitle">
          Ask questions, search the web, revisit past conversations, or learn from your documents.
        </p>

        <div className="capability-grid">
          {capabilitySuggestions.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.title}
                className="capability-card"
                onClick={() => {
                  if (item.opensStudy) setStudyOpen(true);
                  onSelect(item.prompt);
                }}
              >
                <div className="capability-head">
                  <span className="capability-icon"><Icon size={15} /></span>
                  <strong>{item.title}</strong>
                  <ArrowUpRight size={14} className="capability-arrow" />
                </div>
                <p>{item.description}</p>
              </button>
            );
          })}
        </div>

        <div className="study-drawer">
          <button
            type="button"
            className="study-toggle"
            aria-expanded={studyOpen}
            onClick={() => setStudyOpen((open) => !open)}
          >
            <span>
              <GraduationCap size={14} />
              UBSE Study Settings (Class {boardContext.classLevel}
              {boardContext.subject ? ` · ${boardContext.subject}` : ""})
            </span>
            <ChevronDown size={14} className={studyOpen ? "rotated" : ""} />
          </button>

          {studyOpen && (
            <div className="study-settings">
              <label className="setting-field">
                <span>Class</span>
                <select
                  value={boardContext.classLevel}
                  onChange={(event) => {
                    setField("classLevel", event.target.value);
                    setField("subject", "");
                    setField("stream", "");
                  }}
                >
                  <option value="10">Class 10</option>
                  <option value="12">Class 12</option>
                </select>
              </label>
              <label className="setting-field subject-setting">
                <span>Subject</span>
                <input
                  list="ubse-subjects"
                  value={boardContext.subject}
                  onChange={(event) => setField("subject", event.target.value)}
                  placeholder="Choose or type a subject"
                />
                <datalist id="ubse-subjects">
                  {subjects.map((subject) => <option key={subject} value={subject} />)}
                </datalist>
              </label>
              {boardContext.classLevel === "12" && (
                <label className="setting-field">
                  <span>Stream</span>
                  <select value={boardContext.stream} onChange={(event) => setField("stream", event.target.value)}>
                    <option value="">Any stream</option>
                    <option>PCM</option><option>PCB</option><option>Arts</option>
                    <option>Commerce</option><option>Agriculture</option><option>Vocational</option>
                  </select>
                </label>
              )}
              <label className="setting-field language-setting">
                <span><Languages size={14} /> Answer in</span>
                <select value={boardContext.language} onChange={(event) => setField("language", event.target.value)}>
                  <option>Auto</option><option>English</option><option>हिन्दी</option>
                </select>
              </label>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
