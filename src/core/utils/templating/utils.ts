/**
 * if match is a string like {{unknownHelper arg1 arg2}}
 * it will add `\\` to its prefix, signaling handlebars should ignore it
 *
 * https://handlebarsjs.com/guide/expressions.html#escaping-handlebars-expressions
 *
 * Handlebars reads `\{{` as a literal `{{`, but two or more backslashes before
 * `{{` as literal backslashes (one fewer) followed by a live expression. So
 * adding one backslash, as this used to do for every `{{`, made an expression
 * that already had a backslash in front live instead of literal.
 *
 * Each `{{` is now escaped by what follows it and the backslashes before it:
 * - a known helper: add one backslash, exactly as before;
 * - anything else, no backslash: add one, as before;
 * - anything else, one backslash: already literal, leave it;
 * - anything else, two or more: keep them, add an empty `{{!}}` comment
 *   (which takes the live slot and renders nothing), then escape the `{{`.
 *   The output keeps the same backslashes and shows the expression as text.
 */
function escapeMatchFromHandlebars(match: string, helperNames: string[]) {
  return match.replace(
    /(\\*){{(?=\s*([^\s}]*))/g,
    (_whole, backslashes: string, nextToken: string) => {
      if (helperNames.includes(nextToken) || backslashes.length === 0) {
        return `${backslashes}\\{{`;
      }
      if (backslashes.length === 1) {
        return backslashes + "{{";
      }
      return `${backslashes}{{!}}\\{{`;
    }
  );
}

export function wrapUnexpectedTemplateCaptures(
  template: string,
  allHelpers: Record<string, unknown>
) {
  const helperNames = Object.keys(allHelpers);
  return template.replace(
    // NOTE: breaks when "{{ }}" does not contain helper name and it comes in start 
    // example: "{id: {{ }}, name: {{ urlParam \'name\' }} }"
    //
    // The first alternative is the original single-line pattern. The second one
    // runs only where the first finds no match: an expression whose `}}` is on
    // a later line. Handlebars still reads such an expression, so without it
    // `{{lookup⏎headers 'x'}}` would reach Handlebars unescaped. Its first
    // token stops at whitespace or `}`, and the match ends at the first `}}`,
    // which is the same span Handlebars reads as one expression.
    // Both alternatives also take the backslashes right before the `{{`, so
    // the escape can account for them. The second one skips a `{{` with
    // exactly one backslash before it: Handlebars reads that as escaped text
    // running up to the next `{{`, not as an expression ending at `}}`.
    /(\\*){{\s*(\S+)(.*?)}}|(?:(\\{2,})|(?<!\\)){{\s*([^\s}]+)([\s\S]*?)}}/g,
    (completeMatch, _singleLineBackslashes, singleLineFirstGroup, _singleLineRest, _multiLineBackslashes, multiLineFirstGroup) => {
      const firstMatchedGroup: string = singleLineFirstGroup ?? multiLineFirstGroup;
      const matchContainsKnownHelper = helperNames.some((helperName) => {
        return firstMatchedGroup.trim() === helperName;
      });

      if (!matchContainsKnownHelper) {
        return escapeMatchFromHandlebars(completeMatch, helperNames);
      } else {
        return completeMatch;
      }
    }
  );
}
