import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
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
});
