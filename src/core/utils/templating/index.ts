import { compile, parse } from "handlebars";

import requestHelpers from "./helpers/requestHelpers";
import { MockContextParams } from "../../../types/internal";
import { wrapUnexpectedTemplateCaptures } from "./utils";

type TemplateStatement = ReturnType<typeof parse>["body"][number];

interface MustacheShape {
    escaped: boolean;
    path: { type: string; original?: unknown };
}

// After escaping, the only statements that may run are text, comments and
// `{{knownHelper ...}}` calls whose output Handlebars HTML-escapes. Anything
// else (a path such as `{{headers.x}}`, `{{lookup ...}}`, a block, a partial,
// a triple-stash `{{{ }}}`) means an expression got past the escaping.
const isAllowedStatement = (statement: TemplateStatement, helperNames: string[]): boolean => {
    if (statement.type === "ContentStatement" || statement.type === "CommentStatement") {
        return true;
    }
    if (statement.type !== "MustacheStatement") {
        return false;
    }

    const mustache = statement as unknown as MustacheShape;
    return mustache.escaped
        && mustache.path.type === "PathExpression"
        && typeof mustache.path.original === "string"
        && helperNames.includes(mustache.path.original);
};

export const renderTemplate = (template: string, params: MockContextParams): string => {
    const allHelpers = {...requestHelpers(params)}
    const wrappedTemplate = wrapUnexpectedTemplateCaptures(template, allHelpers);

    // Parse once, check that only known helpers can run, then compile the
    // checked tree. A template that fails the check is refused the same way
    // a template Handlebars can't parse is.
    const ast = parse(wrappedTemplate);
    const helperNames = Object.keys(allHelpers);
    if (!ast.body.every((statement) => isAllowedStatement(statement, helperNames))) {
        throw new Error("Mock template contains an unsupported expression");
    }

    const hbsTemplate = compile(ast);
    return hbsTemplate(params, {
        helpers: allHelpers
    });
};
