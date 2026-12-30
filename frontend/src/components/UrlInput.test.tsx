import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { translate } from "../i18n";
import UrlInput from "./UrlInput";

const URL = "https://example.test/watch?v=1";

function render(value: string): string {
  return renderToStaticMarkup(
    <UrlInput
      value={value}
      onChange={() => {}}
      onFetch={() => {}}
      onSearch={() => {}}
      loading={false}
      error={null}
    />,
  );
}

/** The first tag in `markup` containing `needle`, e.g. `type="text"`. */
function tagContaining(markup: string, needle: string): string {
  const tags = markup.match(/<[a-zA-Z][^>]*>/g) ?? [];
  const tag = tags.find((candidate) => candidate.includes(needle));
  if (!tag) throw new Error(`no tag containing ${needle} in markup:\n${markup}`);
  return tag;
}

/** React escapes text in SSR markup; compare like with like. */
function esc(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/'/g, "&#x27;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

describe("UrlInput", () => {
  it("shows the URL the page holds instead of keeping its own copy", () => {
    // Regression for #32: the field held its own `value` state, so clearing
    // the page's URL left the finished URL in the field. A field with no state
    // of its own always renders what it is given — including nothing.
    expect(tagContaining(render(URL), 'type="text"')).toContain(
      `value="${URL}"`,
    );
  });

  it("renders an empty field once the page clears the URL", () => {
    const markup = render("");

    expect(tagContaining(markup, 'type="text"')).toContain('value=""');
    expect(markup).not.toContain("example.test");
  });

  it("offers 'open the link' for a pasted URL", () => {
    const markup = render(URL);

    expect(markup).toContain(esc(translate("search.openLink")));
    expect(markup).toContain("arrow_forward");
    expect(markup).not.toContain(translate("search.tooShort"));
  });

  it("offers 'search' for plain text, with no URL error", () => {
    const markup = render("daft punk");

    expect(markup).toContain(translate("search.submit"));
    expect(markup).toContain("search");
    expect(markup).not.toContain(translate("url.required"));
  });

  it("labels the field with the smart-field copy", () => {
    expect(render("daft punk")).toContain(translate("search.fieldLabel"));
  });
});
