import Link from "next/link";
import type { ReactNode } from "react";
import Markdown, { type Components } from "react-markdown";

interface MessageContentProps {
  content: string;
  closeChat: () => void;
  isUser: boolean;
}

// Extracted markdown components to avoid inline function definitions
function createMarkdownComponents(
  closeChat: () => void,
  isUser: boolean,
): Components {
  const handleCloseChat = () => {
    if (globalThis.matchMedia("(max-width: 767px)").matches) {
      closeChat();
    }
  };

  return {
    a: ({ href, children }: { href?: string; children?: ReactNode }) => {
      if (!href) return <span>{children}</span>;
      const isInternalLink = href.startsWith("/");
      if (isInternalLink) {
        return (
          <Link
            href={href}
            onClick={handleCloseChat}
            className="text-amber-600 hover:text-amber-700 underline underline-offset-2 transition-colors dark:text-amber-400 dark:hover:text-amber-300"
          >
            {children}
          </Link>
        );
      }
      return (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="text-amber-600 hover:text-amber-700 underline underline-offset-2 transition-colors dark:text-amber-400 dark:hover:text-amber-300"
        >
          {children}
        </a>
      );
    },
    p: ({ children }: { children?: ReactNode }) => (
      <p className="mb-2 last:mb-0">{children}</p>
    ),
    h1: ({ children }: { children?: ReactNode }) => (
      <h1 className="text-lg font-bold mb-2">{children}</h1>
    ),
    h2: ({ children }: { children?: ReactNode }) => (
      <h2 className="text-base font-bold mb-2">{children}</h2>
    ),
    h3: ({ children }: { children?: ReactNode }) => (
      <h3 className="text-sm font-semibold mb-1">{children}</h3>
    ),
    ul: ({ children }: { children?: ReactNode }) => (
      <ul className="list-disc list-outside ml-4 mb-2 space-y-1">{children}</ul>
    ),
    ol: ({ children }: { children?: ReactNode }) => (
      <ol className="list-decimal list-outside ml-4 mb-2 space-y-1">
        {children}
      </ol>
    ),
    li: ({ children }: { children?: ReactNode }) => {
      if (!children || (typeof children === "string" && !children.trim())) {
        return null;
      }
      return <li className="pl-1">{children}</li>;
    },
    hr: () => <hr className="my-4 border-zinc-200 dark:border-zinc-700" />,
    code: ({
      children,
      className,
    }: {
      children?: ReactNode;
      className?: string;
    }) => {
      const isInline = !className;
      if (isInline) {
        return (
          <code
            className={`px-1 py-0.5 rounded text-xs font-mono ${
              isUser
                ? "bg-zinc-700 text-zinc-200"
                : "bg-zinc-200 text-zinc-800 dark:bg-zinc-700 dark:text-zinc-200"
            }`}
          >
            {children}
          </code>
        );
      }
      return <code className={className}>{children}</code>;
    },
    pre: ({ children }: { children?: ReactNode }) => (
      <pre className="p-3 rounded-lg bg-zinc-200 dark:bg-zinc-700 overflow-x-auto mb-2 text-xs">
        {children}
      </pre>
    ),
    strong: ({ children }: { children?: ReactNode }) => (
      <strong className="font-semibold">{children}</strong>
    ),
    em: ({ children }: { children?: ReactNode }) => (
      <em className="italic">{children}</em>
    ),
  };
}

export function MessageContent({
  content,
  closeChat,
  isUser,
}: Readonly<MessageContentProps>) {
  const components = createMarkdownComponents(closeChat, isUser);

  return <Markdown components={components}>{content}</Markdown>;
}
