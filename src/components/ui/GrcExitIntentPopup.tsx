import { useState, useEffect } from "react";
import { X, ShieldCheck, Send, CheckCircle2 } from "lucide-react";

const QUICK_TOPICS = [
  "Looking for specific compliance info",
  "Need pricing or consultation",
  "Exploring platform demo",
  "Just browsing",
];

export const GrcExitIntentPopup = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<string | null>(null);
  const [isSubmitted, setIsSubmitted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const hasSeen = sessionStorage.getItem("govenics_exit_intent_shown");
    if (hasSeen) return;

    const handleMouseLeave = (e: MouseEvent) => {
      if (e.clientY <= 0) {
        setIsOpen(true);
        sessionStorage.setItem("govenics_exit_intent_shown", "true");
        document.removeEventListener("mouseleave", handleMouseLeave);
      }
    };

    document.addEventListener("mouseleave", handleMouseLeave);
    return () => {
      document.removeEventListener("mouseleave", handleMouseLeave);
    };
  }, []);

  const handleClose = () => {
    setIsOpen(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const combined = [selectedTopic, feedback.trim()].filter(Boolean).join(" — ");
    if (!combined) return;

    setIsSubmitting(true);
    try {
      await fetch("/api/supabase/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table: "Exit_Intent_Feedback",
          "Feedback": combined,
          "Source Page": window.location.pathname,
          "Timestamp": new Date().toISOString(),
        }),
      });
    } catch (err) {
      console.warn("Exit feedback submission error:", err);
    } finally {
      setIsSubmitting(false);
    }

    setIsSubmitted(true);
    setTimeout(() => {
      setIsOpen(false);
    }, 1800);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-[#0C1B3A]/70 backdrop-blur-sm p-4 animate-fade-in">
      <div className="relative bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden border border-slate-200/90 animate-scale-up">
        {/* GOVENICS Navy & Royal-Blue Header */}
        <div className="bg-gradient-to-r from-[#0C1B3A] via-[#0C2D9C] to-[#2563EB] px-6 py-5 text-white relative">
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 p-1.5 text-blue-100 hover:text-white hover:bg-white/15 rounded-lg transition-colors"
            aria-label="Close dialog"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-white" />
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase tracking-widest text-blue-200 block">
                GOVENICS GRC Intelligence
              </span>
              <h2 className="text-lg font-extrabold tracking-tight leading-snug text-white">
                Before you go
              </h2>
            </div>
          </div>
          <p className="text-xs text-blue-100 mt-2.5 leading-relaxed">
            Your compliance and risk posture is our priority. Share a quick note so we can tailor our advisory and platform to your needs.
          </p>
        </div>

        <div className="p-6 space-y-4">
          {isSubmitted ? (
            <div className="py-8 text-center space-y-2.5">
              <div className="w-12 h-12 rounded-2xl bg-[#EAF1FF] text-[#0C2D9C] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <p className="text-sm font-extrabold text-[#0C1B3A]">
                Thank you for your feedback
              </p>
              <p className="text-xs text-slate-500">
                Your response has been recorded by the GOVENICS team.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Quick Topic Pills */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Quick reason (optional)
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_TOPICS.map((topic) => {
                    const active = selectedTopic === topic;
                    return (
                      <button
                        key={topic}
                        type="button"
                        onClick={() => setSelectedTopic(active ? null : topic)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-all ${
                          active
                            ? "bg-[#0C2D9C] text-white border-[#0C2D9C]"
                            : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-[#EAF1FF] hover:text-[#0C2D9C] hover:border-blue-200"
                        }`}
                      >
                        {topic}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Feedback Input */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 block">
                  Your feedback
                </label>
                <textarea
                  value={feedback}
                  onChange={(e) => setFeedback(e.target.value)}
                  placeholder="Tell us what you were looking for or how we can improve..."
                  className="w-full min-h-[96px] bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition-all resize-none"
                  required={!selectedTopic}
                />
              </div>

              {/* Actions */}
              <div className="space-y-2 pt-1">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full h-11 bg-gradient-to-r from-[#0C1B3A] via-[#0C2D9C] to-[#2563EB] hover:from-[#0C2D9C] hover:to-[#1D4ED8] text-white rounded-xl text-xs font-extrabold shadow-md shadow-blue-900/20 transition-all inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? "Submitting..." : "Submit Feedback"}</span>
                </button>
                <button
                  type="button"
                  onClick={handleClose}
                  className="w-full py-2 text-[11px] font-semibold text-slate-500 hover:text-[#0C1B3A] transition-colors"
                >
                  No thanks, continue browsing
                </button>
              </div>
            </form>
          )}

          <div className="pt-2 border-t border-slate-100 text-center">
            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
              Enterprise Privacy Protected · GOVENICS
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
