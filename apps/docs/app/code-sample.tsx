import hljs from "highlight.js/lib/common";
import { CopyCode } from "./docs/copy-code";

export function CodeSample({
  code,
  language = "text",
  label = language,
}: {
  code: string;
  language?: string;
  label?: string;
}) {
  const highlighted = hljs.getLanguage(language)
    ? hljs.highlight(code, { language, ignoreIllegals: true }).value
    : undefined;

  return (
    <div className="code-sample">
      <div className="code-bar">
        <span>{label}</span>
        <CopyCode code={code} />
      </div>
      <pre tabIndex={0} aria-label={`${label} code sample`}>
        {highlighted === undefined ? (
          <code>{code}</code>
        ) : (
          <code dangerouslySetInnerHTML={{ __html: highlighted }} />
        )}
      </pre>
    </div>
  );
}
