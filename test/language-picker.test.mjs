import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import vm from "node:vm";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

// Pull the real helpers out of App.tsx instead of re-implementing them, so this
// test fails if the shipped code changes behaviour.
const declared = [
  "LANG_STORAGE_KEY",
  "SUPPORTED_LANGS",
  "readStoredLang",
  "storeLang",
  "resolveTelegramLang",
  "LANG_MENU_LABELS",
];

function loadHelpers(storage) {
  const start = appSource.indexOf("const LANG_STORAGE_KEY");
  const end = appSource.indexOf("const LANG_MENU_LABELS");
  assert.ok(start > 0 && end > start, "language helpers must still live together");
  const block = appSource.slice(start, end) + appSource.slice(end, appSource.indexOf("};", end) + 2);

  const module = { exports: {} };
  const transpiled = ts.transpileModule(
    `const localStorage = globalThis.__storage;\n${block}\nmodule.exports = { LANG_STORAGE_KEY, SUPPORTED_LANGS, readStoredLang, storeLang, resolveTelegramLang, LANG_MENU_LABELS };`,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
  ).outputText;

  const context = vm.createContext({
    module,
    exports: module.exports,
    globalThis: { __storage: storage },
    console,
  });
  vm.runInContext(transpiled, context);
  return module.exports;
}

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => (Object.hasOwn(data, key) ? data[key] : null),
    setItem: (key, value) => { data[key] = String(value); },
  };
}

test("the language list is exactly the six offered languages", () => {
  const { SUPPORTED_LANGS, LANG_MENU_LABELS } = loadHelpers(memoryStorage());
  assert.deepEqual([...SUPPORTED_LANGS], ["en", "zh-CN", "zh-TW", "ja", "ko", "ru"]);
  for (const lang of SUPPORTED_LANGS) {
    assert.ok(LANG_MENU_LABELS[lang]?.name, `${lang} needs a menu label`);
    assert.ok(LANG_MENU_LABELS[lang]?.aria, `${lang} needs an accessible name`);
  }
});

test("a stored choice outranks every Telegram locale", () => {
  const helpers = loadHelpers(memoryStorage({ whos_nearby_lang: "ja" }));
  assert.equal(helpers.readStoredLang(), "ja");
  // This is the precedence the init path applies: stored ?? telegram.
  for (const code of ["en", "ru", "zh-hans", "ko", "zh-hant"]) {
    assert.equal(helpers.readStoredLang() ?? helpers.resolveTelegramLang(code), "ja");
  }
});

test("Telegram locales map to the right language, including both Chinese scripts", () => {
  const { resolveTelegramLang } = loadHelpers(memoryStorage());
  assert.equal(resolveTelegramLang("zh-hans"), "zh-CN");
  assert.equal(resolveTelegramLang("zh-CN"), "zh-CN");
  assert.equal(resolveTelegramLang("zh-hant"), "zh-TW");
  assert.equal(resolveTelegramLang("zh-TW"), "zh-TW");
  assert.equal(resolveTelegramLang("zh-HK"), "zh-TW");
  assert.equal(resolveTelegramLang("ja"), "ja");
  assert.equal(resolveTelegramLang("ko-KR"), "ko");
  assert.equal(resolveTelegramLang("ru-RU"), "ru");
  assert.equal(resolveTelegramLang("en-GB"), "en");
  assert.equal(resolveTelegramLang("de"), "en", "an unsupported locale falls back to English");
  assert.equal(resolveTelegramLang(""), "en");
});

test("choosing a language persists it and a bad stored value is ignored", () => {
  const storage = memoryStorage();
  const helpers = loadHelpers(storage);
  assert.equal(helpers.readStoredLang(), null);

  helpers.storeLang("ru");
  assert.equal(storage.data.whos_nearby_lang, "ru");
  assert.equal(loadHelpers(storage).readStoredLang(), "ru");

  const corrupt = loadHelpers(memoryStorage({ whos_nearby_lang: "klingon" }));
  assert.equal(corrupt.readStoredLang(), null, "an unknown stored value must not win");
});

test("a storage that throws cannot break the language switch", () => {
  const throwing = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); },
  };
  const helpers = loadHelpers(throwing);
  assert.equal(helpers.readStoredLang(), null);
  assert.doesNotThrow(() => helpers.storeLang("ja"));
});

test("the header renders the picker and the init path uses the stored choice", () => {
  assert.match(appSource, /data-testid="button-language"/);
  assert.match(appSource, /data-testid="menu-language"/);
  assert.match(appSource, /setLang\(readStoredLang\(\) \?\? resolveTelegramLang\(tgLangCode\)\)/);
  assert.match(appSource, /storeLang\(option\)/);
  assert.doesNotMatch(appSource, /rafflePayment|RafflePayment/, "the raffle panel must stay gone");
  for (const name of declared) {
    assert.ok(appSource.includes(name), `${name} must still be declared`);
  }
});
