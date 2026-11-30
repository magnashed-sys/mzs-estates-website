import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, imports = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
  }).outputText;
  vm.runInNewContext(code, {exports, URL, require: name => imports[name]});
  return exports;
}
test('AI attribution reports only known sources on public pages', () => {
  const routing = load('i18n/public-routing.ts');
  const {aiReferral} = load('lib/analytics/public.ts', {'../../i18n/public-routing': routing});
  const page = 'https://www.mzsgroup.com/nl/real-estate';
  assert.equal(aiReferral(page + '?utm_source=chatgpt.com&token=x', ''), 'chatgpt.com');
  assert.equal(aiReferral(page, 'https://www.perplexity.ai/search/private'), 'perplexity.ai');
  assert.equal(aiReferral(page, 'https://chatgpt.com.example.org/'), undefined);
  assert.equal(aiReferral(page + '?utm_source=unknown', ''), undefined);
  assert.equal(aiReferral('https://www.mzsgroup.com/private', 'https://chatgpt.com'), undefined);
});
