import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

/** Tailwind arbitrary values: a hex color, a pixel length, or a bracketed font size. */
const arbitraryValue = /(?:^|[\s"'`])((?:[a-z0-9-]+:)*[a-z0-9_-]*\[[^\]]+\])/g;

function stringsIn(node) {
  if (!node) return [];
  if (node.type === "Literal" && typeof node.value === "string") return [node];
  if (node.type === "TemplateLiteral") return node.quasis;
  if (node.type === "JSXExpressionContainer") return stringsIn(node.expression);
  if (node.type === "BinaryExpression" && node.operator === "+") {
    return [...stringsIn(node.left), ...stringsIn(node.right)];
  }
  if (node.type === "ConditionalExpression") {
    return [...stringsIn(node.consequent), ...stringsIn(node.alternate)];
  }
  if (node.type === "LogicalExpression") {
    return [...stringsIn(node.left), ...stringsIn(node.right)];
  }
  return [];
}

const designSystem = {
  rules: {
    "no-arbitrary-values": {
      meta: {
        type: "problem",
        docs: {
          description: "Disallow Tailwind arbitrary values. Use tokens from web/DESIGN.md (shared by admin).",
        },
        messages: {
          arbitrary:
            "Arbitrary value \"{{value}}\". Use a token from web/DESIGN.md (bg-primary, text-body, h-16, rounded-lg) instead of a bracket value.",
        },
        schema: [],
      },
      create(context) {
        function check(node, raw) {
          for (const match of raw.matchAll(arbitraryValue)) {
            context.report({
              node,
              messageId: "arbitrary",
              data: { value: match[1] },
            });
          }
        }

        return {
          JSXAttribute(node) {
            if (node.name?.type !== "JSXIdentifier" || node.name.name !== "className") return;
            for (const part of stringsIn(node.value)) {
              const raw = part.type === "TemplateElement" ? part.value.raw : part.value;
              if (typeof raw === "string") check(part, raw);
            }
          },
          VariableDeclarator(node) {
            if (node.id.type !== "Identifier" || !/class/i.test(node.id.name)) return;
            for (const part of stringsIn(node.init)) {
              const raw = part.type === "TemplateElement" ? part.value.raw : part.value;
              if (typeof raw === "string") check(part, ` ${raw}`);
            }
          },
        };
      },
    },
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts"]),
  {
    files: ["src/**/*.{tsx,jsx}"],
    plugins: { "design-system": designSystem },
    rules: {
      "design-system/no-arbitrary-values": "error",
    },
  },
]);

export default eslintConfig;
