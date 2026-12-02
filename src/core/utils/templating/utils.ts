/**
 * if match is a string like {{unknownHelper arg1 arg2}}
 * it will add `\\` to its prefix, signaling handlebars should ignore it
 *
 * https://handlebarsjs.com/guide/expressions.html#escaping-handlebars-expressions
 */
function escapeMatchFromHandlebars(match: string) {
  return match.replace(/({{)/g, "\\$1");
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
    /{{\s*(\S+)(.*?)}}|{{\s*([^\s}]+)([\s\S]*?)}}/g,
    (completeMatch, singleLineFirstGroup, _singleLineRest, multiLineFirstGroup) => {
      const firstMatchedGroup: string = singleLineFirstGroup ?? multiLineFirstGroup;
      const matchContainsKnownHelper = helperNames.some((helperName) => {
        return firstMatchedGroup.trim() === helperName;
      });

      if (!matchContainsKnownHelper) {
        return escapeMatchFromHandlebars(completeMatch);
      } else {
        return completeMatch;
      }
    }
  );
}
