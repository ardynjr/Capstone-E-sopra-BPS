import React from "react";

interface FormattedAITextProps {
  text: string;
}

function renderInlineFormatting(line: string) {
  // Pisahkan bold (**...**) dan inline code (`...`)
  const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900 dark:text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-blue-50 dark:bg-slate-700/80 text-blue-700 dark:text-blue-300 font-mono text-xs border border-blue-100 dark:border-slate-600"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

/**
 * Merender teks Markdown ringan dari AI (heading, bold, inline code, bullet, nomor) secara aman
 */
export function FormattedAIText({ text }: FormattedAITextProps) {
  const lines = String(text || "").split("\n");

  return (
    <div className="space-y-1.5 text-sm leading-relaxed text-slate-700 dark:text-slate-200 break-words">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }

        if (line === "---" || line === "***") {
          return <hr key={idx} className="border-slate-200 dark:border-slate-700 my-2" />;
        }

        if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
          const clean = line.replace(/^#{1,3}\s+/, "");
          return (
            <h4
              key={idx}
              className="font-semibold text-slate-900 dark:text-white pt-1.5 text-sm"
            >
              {renderInlineFormatting(clean)}
            </h4>
          );
        }

        if (/^[-*•]\s+/.test(line)) {
          const clean = line.replace(/^[-*•]\s+/, "");
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="text-purple-600 dark:text-purple-400 mt-0.5 shrink-0">•</span>
              <span className="flex-1 min-w-0">{renderInlineFormatting(clean)}</span>
            </div>
          );
        }

        const numMatch = line.match(/^(\d+\.)\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-1">
              <span className="font-semibold text-blue-600 dark:text-blue-400 min-w-[1.25rem] shrink-0">
                {numMatch[1]}
              </span>
              <span className="flex-1 min-w-0">{renderInlineFormatting(numMatch[2])}</span>
            </div>
          );
        }

        return <p key={idx}>{renderInlineFormatting(line)}</p>;
      })}
    </div>
  );
}
