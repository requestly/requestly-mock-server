import { compile, parse } from "handlebars";

import requestHelpers from "./helpers/requestHelpers";
import { MockContextParams } from "../../../types/internal";
import { wrapUnexpectedTemplateCaptures } from "./utils";

type TemplateStatement = ReturnType<typeof parse>["body"][number];

interface ExpressionShape {
    type: string;
    original?: unknown;
}

interface CallShape {
    path: ExpressionShape;
    params?: ExpressionShape[];
    hash?: { pairs: { value: ExpressionShape }[] };
}

interface MustacheShape extends CallShape {
    escaped: boolean;
}

// Arguments Handlebars only reads: literals, and paths, which are looked up as
// data and never called.
const DATA_ARGUMENT_TYPES = [
    "StringLiteral",
    "NumberLiteral",
    "BooleanLiteral",
    "UndefinedLiteral",
    "NullLiteral",
    "PathExpression",
];

// A call to a known helper whose arguments (positional and hash) are data or,
// recursively, calls to known helpers. A nested `( ... )` call to anything else
// (`log`, `lookup`, ...) runs before the outer helper, so it is not allowed.
const isAllowedHelperCall = (call: CallShape, helperNames: string[]): boolean => {
    const isAllowedArgument = (argument: ExpressionShape): boolean => {
        if (argument.type === "SubExpression") {
            return isAllowedHelperCall(argument as unknown as CallShape, helperNames);
        }
        return DATA_ARGUMENT_TYPES.includes(argument.type);
    };

    return call.path.type === "PathExpression"
        && typeof call.path.original === "string"
        && helperNames.includes(call.path.original)
        && (call.params ?? []).every(isAllowedArgument)
        && (call.hash?.pairs ?? []).every((pair) => isAllowedArgument(pair.value));
};

// After escaping, the only statements that may run are text, comments and
// `{{knownHelper ...}}` calls whose output Handlebars HTML-escapes. Anything
// else (a path such as `{{headers.x}}`, `{{lookup ...}}`, a block, a partial,
// a triple-stash `{{{ }}}`, a nested call to another helper) means an
// expression got past the escaping.
const isAllowedStatement = (statement: TemplateStatement, helperNames: string[]): boolean => {
    if (statement.type === "ContentStatement" || statement.type === "CommentStatement") {
        return true;
    }
    if (statement.type !== "MustacheStatement") {
        return false;
    }

    const mustache = statement as unknown as MustacheShape;
    return mustache.escaped && isAllowedHelperCall(mustache, helperNames);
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
