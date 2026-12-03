import { defaultSchema } from "rehype-sanitize";

const SAFE_TAG_NAMES = (defaultSchema.tagNames ?? []).filter(
  (tag) =>
    ![
      "script",
      "style",
      "iframe",
      "object",
      "embed",
      "form",
      "textarea",
      "select",
      "button",
    ].includes(tag),
);

/**
 * Strict sanitize schema for user-generated Markdown and public share links:
 * - Preserves highlight.js classes on code blocks
 * - Enforces safe URL protocols (blocks javascript:, data:, vbscript:)
 * - Strips dangerous embeds and enforces safe anchor attributes
 */
export const markdownSanitizeSchema = {
  ...defaultSchema,
  tagNames: SAFE_TAG_NAMES,
  protocols: {
    ...defaultSchema.protocols,
    href: ["http", "https", "mailto"],
    src: ["http", "https"],
  },
  attributes: {
    ...defaultSchema.attributes,
    a: [
      ...(defaultSchema.attributes?.a ?? []),
      ["href"],
      ["title"],
      ["rel", "noopener", "noreferrer", "nofollow"],
      ["target", "_blank"],
    ],
    code: [
      ...(defaultSchema.attributes?.code ?? []),
      ["className", /^language-[\w-]+$/],
      ["className", "hljs"],
    ],
    span: [
      ...(defaultSchema.attributes?.span ?? []),
      ["className", /^hljs-[\w-]+$/],
      ["className", "hljs"],
    ],
    pre: [
      ...(defaultSchema.attributes?.pre ?? []),
      ["className", /^language-[\w-]+$/],
      ["className", "hljs"],
    ],
    input: [
      ["type", "checkbox"],
      ["checked"],
      ["disabled"],
    ],
    th: [
      ...(defaultSchema.attributes?.th ?? []),
      ["align", "left", "center", "right", "justify", "char"],
      ["colSpan", "rowSpan"],
    ],
    td: [
      ...(defaultSchema.attributes?.td ?? []),
      ["align", "left", "center", "right", "justify", "char"],
      ["colSpan", "rowSpan"],
    ],
    img: [
      ...(defaultSchema.attributes?.img ?? []),
      ["src"],
      ["alt"],
      ["title"],
      ["width"],
      ["height"],
      ["loading"],
    ],
  },
  clobberPrefix: "user-content-",
} as const;
