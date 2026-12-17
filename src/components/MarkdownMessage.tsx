import React, { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Copy } from 'lucide-react';

interface MarkdownMessageProps {
  content: string;
}

function isSafeUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url, 'https://example.com');
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export const MarkdownMessage: React.FC<MarkdownMessageProps> = ({ content }) => {
  return (
    <div className="dooms-markdown text-[15px] text-[#ECFDF5]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a({ href, children }) {
            if (!isSafeUrl(href)) {
              return <span className="text-[#34D399]">{children}</span>;
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
          code({ className, children, ...props }) {
            const match = /language-([\w-]+)/.exec(className || '');
            const rawCode = String(children).replace(/\n$/, '');
            const isBlock = Boolean(match) || rawCode.includes('\n');

            if (!isBlock) {
              return (
                <code
                  className="font-mono-code rounded bg-[#07130F] px-1.5 py-0.5 text-[0.86em] text-[#34D399] border border-emerald-500/20"
                  {...props}
                >
                  {children}
                </code>
              );
            }

            return <CodeBlock language={match?.[1] || 'code'} code={rawCode} />;
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
};

const CodeBlock: React.FC<{ language: string; code: string }> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-xl border border-emerald-500/20 bg-[#050E0B]">
      <div className="flex items-center justify-between border-b border-emerald-500/15 bg-[#091A14] px-3.5 py-2 text-xs text-[#94B8AA]">
        <span className="font-mono-code lowercase">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#ECFDF5]/80 transition-colors hover:bg-emerald-500/15 hover:text-[#34D399] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[#34D399]" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3.5 text-[13px] leading-relaxed text-[#ECFDF5] font-mono-code">
        <code>{code}</code>
      </pre>
    </div>
  );
};
