/** Both exceptions and failed result objects can turn a broken check into an empty success. */
function silent(body, isCatch) {
  const statements = body.type === 'BlockStatement' ? body.body : [body];
  const [statement] = statements;
  if (!statement) {
    return isCatch;
  }
  if (statements.length !== 1 || statement.type !== 'ReturnStatement') {
    return false;
  }
  const value = statement.argument;
  if (!value) {
    return isCatch;
  }
  return (
    (value.type === 'Literal' && [null, false, 0, ''].includes(value.value)) ||
    (value.type === 'ArrayExpression' && !value.elements.length) ||
    (value.type === 'ObjectExpression' && !value.properties.length)
  );
}

export default {
  meta: { name: 'repo-slop' },
  rules: {
    'no-silent-catch': {
      meta: {
        type: 'problem',
        schema: [],
        messages: {
          silent: 'Handle the failure or explain inside the branch why it is safe to ignore.',
        },
      },
      create(context) {
        function check(node, body) {
          if (
            silent(body, node.type === 'CatchClause') &&
            !context.sourceCode.getCommentsInside(body).some((comment) => comment.value.trim())
          ) {
            context.report({ node, messageId: 'silent' });
          }
        }
        return {
          CatchClause(node) {
            check(node, node.body);
          },
          IfStatement(node) {
            const { test } = node;
            if (
              test.type === 'UnaryExpression' &&
              test.operator === '!' &&
              test.argument.type === 'MemberExpression' &&
              !test.argument.computed &&
              test.argument.property.name === 'ok'
            ) {
              check(node, node.consequent);
            }
          },
        };
      },
    },
  },
};
