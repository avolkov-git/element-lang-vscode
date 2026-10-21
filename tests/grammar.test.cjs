// Keyword spellings: official local 1C:Element 9.2.4-6 reference;
// additional literals and X BQL spellings: bundled 1C IDE 9.1.9-17 grammar/vocabulary.
const assert = require('node:assert/strict');
const { test, before } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const textmate = require('vscode-textmate');
const oniguruma = require('vscode-oniguruma');
const pairs = require('./keyword-pairs.json');
const root = path.join(__dirname, '..');
let grammar;

before(async () => {
  const wasm = fs.readFileSync(require.resolve('vscode-oniguruma/release/onig.wasm'));
  await oniguruma.loadWASM(wasm.buffer.slice(wasm.byteOffset, wasm.byteOffset + wasm.byteLength));
  const registry = new textmate.Registry({
    onigLib: Promise.resolve({
      createOnigScanner: (patterns) => new oniguruma.OnigScanner(patterns),
      createOnigString: (s) => new oniguruma.OnigString(s)
    }),
    loadGrammar: async () => JSON.parse(fs.readFileSync(path.join(root, 'syntaxes/xbsl.tmLanguage.json'), 'utf8'))
  });
  grammar = await registry.loadGrammar('source.xbsl');
});

function tokens(source) {
  let state = textmate.INITIAL;
  return source.split('\n').flatMap((line) => {
    const result = grammar.tokenizeLine(line, state);
    state = result.ruleStack;
    return result.tokens.map((t) => ({ text: line.slice(t.startIndex, t.endIndex), scopes: t.scopes }));
  });
}
function hasScope(source, word, scope) {
  const found = tokens(source).find((t) => t.text === word && t.scopes.includes(scope));
  assert.ok(found, `${JSON.stringify(word)} must have ${scope} in ${JSON.stringify(source)}`);
}

const typed = new Set(['Ресурс', 'Байты', 'Версия', 'Время', 'Дата', 'ДатаВремя', 'Длительность', 'Момент', 'Тип', 'Ууид']);
const modifiers = new Set(['знч', 'исп', 'обз', 'пер', 'конст', 'статический']);
const declarations = new Set(['метод', 'структура', 'перечисление', 'исключение', 'конструктор']);
for (const [ru, en] of Object.entries(pairs)) {
  test(`${ru} / ${en}`, () => {
    for (const word of [ru, en]) {
      if (typed.has(ru)) hasScope(`${word}{sample}`, word, 'support.type.literal.xbsl');
      else if (ru === 'Авто') hasScope(`var Value: ${word}`, word, 'support.type.xbsl');
      else if (ru === 'Запрос') hasScope(`${word}{ SELECT Value }`, word, 'keyword.other.query.literal.xbsl');
      else if (['Истина', 'Ложь'].includes(ru)) hasScope(word, word, 'constant.language.boolean.xbsl');
      else if (ru === 'Неопределено') hasScope(word, word, 'constant.language.xbsl');
      else if (['неизвестно', 'ничто', 'никогда'].includes(ru)) hasScope(word, word, 'support.type.xbsl');
      else if (modifiers.has(ru)) hasScope(word, word, 'storage.modifier.xbsl');
      else if (declarations.has(ru)) hasScope(word, word, 'keyword.declaration.xbsl');
      else hasScope(word, word, 'keyword.control.xbsl');
    }
  });
}

test('declaration names and mixed language modifiers', () => {
  for (const line of ['метод Пример()', 'method Example()', 'статический method Mixed()', 'static метод Mixed()', 'abstract статический method Mixed()']) {
    const name = line.match(/([\p{L}]+)\(/u)[1];
    hasScope(line, name, 'entity.name.function.xbsl');
  }
  for (const line of ['структура Пример', 'structure Example', 'enum Example', 'exception Example', 'контракт Пример']) {
    hasScope(line, line.split(' ').at(-1), 'entity.name.type.xbsl');
  }
  for (const line of ['req val Value: String', 'обз val Value: Строка', 'req знч Value: String']) {
    hasScope(line, 'Value', 'variable.other.definition.xbsl');
  }
  hasScope('const VALUE: String = "x"', 'VALUE', 'variable.other.definition.xbsl');
  hasScope('import Std::Time', 'Std::Time', 'entity.name.namespace.xbsl');
  for (const line of ['new Example()', 'новый Example()', 'Value as Example', 'Value это Example']) {
    hasScope(line, 'Example', 'support.type.xbsl');
  }
});

test('type checks end before logical operators in both languages', () => {
  for (const source of ['Value is String and Value != Undefined', 'Значение это Строка и Значение != Неопределено', 'Value это String or Value == Undefined']) {
    const literal = source.endsWith('Undefined') ? 'Undefined' : 'Неопределено';
    hasScope(source, literal, 'constant.language.xbsl');
    const operator = source.includes(' and ') ? 'and' : source.includes(' or ') ? 'or' : 'и';
    hasScope(source, operator, 'keyword.control.xbsl');
  }
});

test('durations in both languages and mixed units', () => {
  for (const word of ['30с', '2ч30м', '50мс', '-1д2ч3м4с5мс', '30s', '2h30m', '50ms', '-1d2h3m4s5ms', '1д2h']) {
    hasScope(word, word, 'constant.numeric.duration.xbsl');
  }
  for (const word of ['50msSuffix', 'prefix50ms']) {
    assert.ok(tokens(word).every((t) => !t.scopes.includes('constant.numeric.duration.xbsl')));
  }
});

test('query keywords and aggregates in both languages, case insensitive', () => {
  const words = ['ВЫБРАТЬ', 'ИЗ', 'ГДЕ', 'КАК', 'МЕЖДУ', 'И', 'ИЛИ', 'НЕ', 'ПО', 'УПОРЯДОЧИТЬ', 'ВОЗР', 'УБЫВ', 'СГРУППИРОВАТЬ', 'ИМЕЮЩИЕ', 'ОБЪЕДИНИТЬ', 'ВСЕ', 'ПЕРВЫЕ', 'РАЗЛИЧНЫЕ', 'ЛЕВОЕ', 'ПРАВОЕ', 'ВНУТРЕННЕЕ', 'СОЕДИНЕНИЕ', 'SELECT', 'FROM', 'WHERE', 'AS', 'BETWEEN', 'AND', 'OR', 'NOT', 'BY', 'ON', 'ORDER', 'ASC', 'DESC', 'GROUP', 'HAVING', 'UNION', 'ALL', 'TOP', 'DISTINCT', 'LEFT', 'RIGHT', 'INNER', 'JOIN'];
  for (const prefix of ['Запрос', 'Query']) {
    for (const word of words.flatMap((w) => [w, w.toLowerCase()])) {
      hasScope(`${prefix}{ ${word} }`, word, 'keyword.control.query.xbql');
    }
    for (const word of ['КОЛИЧЕСТВО', 'СУММА', 'МАКСИМУМ', 'МИНИМУМ', 'СРЕДНЕЕ', 'COUNT', 'SUM', 'MAX', 'MIN', 'AVG'].flatMap((w) => [w, w.toLowerCase()])) {
      hasScope(`${prefix}{ ${word}(Value) }`, word, 'support.function.aggregate.xbql');
    }
    hasScope(`${prefix}{ SELECT Value WHERE Value == %Value }`, '%Value', 'variable.parameter.query.xbql');
  }
});

test('keywords respect case, identifier boundaries and non-code regions', () => {
  for (const word of ['If', 'METHOD', 'TRUE', 'false', 'undefined', 'returnValue', 'some_method', 'методика', 'ifИмя', 'Имяif']) {
    assert.ok(tokens(word).every((t) => !t.scopes.some((s) => /^(keyword\.|storage\.|constant\.language)/.test(s))), word);
  }
  for (const line of ['"if method True return"', "'если метод Истина возврат'", '// if method True return', '/* если method True return */']) {
    assert.ok(tokens(line).every((t) => !t.scopes.some((s) => /^(keyword\.|storage\.|constant\.language)/.test(s))), line);
  }
});

test('Russian demonstration keeps declaration, literal and query scopes', () => {
  const source = fs.readFileSync(path.join(root, 'examples/hello.xbsl'), 'utf8');
  hasScope(source, 'ПолучитьМесяцы', 'entity.name.function.xbsl');
  hasScope(source, 'Месяц', 'entity.name.type.xbsl');
  hasScope(source, 'ВЫБРАТЬ', 'keyword.control.query.xbql');
  hasScope(source, 'КОЛИЧЕСТВО', 'support.function.aggregate.xbql');
  hasScope(source, 'Неопределено', 'constant.language.xbsl');
});

test('English demonstration includes imports, names, constants and embedded queries', () => {
  const source = fs.readFileSync(path.join(root, 'examples/hello-en.xbsl'), 'utf8');
  hasScope(source, 'Std::Time', 'entity.name.namespace.xbsl');
  hasScope(source, 'GetMonths', 'entity.name.function.xbsl');
  hasScope(source, 'Month', 'entity.name.type.xbsl');
  hasScope(source, 'True', 'constant.language.boolean.xbsl');
  hasScope(source, 'False', 'constant.language.boolean.xbsl');
  hasScope(source, 'Undefined', 'constant.language.xbsl');
  hasScope(source, '2h30m50ms', 'constant.numeric.duration.xbsl');
  hasScope(source, 'SELECT', 'keyword.control.query.xbql');
  hasScope(source, 'COUNT', 'support.function.aggregate.xbql');
  hasScope(source, 'Mixed', 'entity.name.function.xbsl');
});
