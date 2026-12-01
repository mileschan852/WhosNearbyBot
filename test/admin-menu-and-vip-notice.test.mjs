import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appSource = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");

test("opening the admin menu closes the profile card first", () => {
  const menuButton = appSource.match(
    /onClick=\{\(e\) => \{ e\.stopPropagation\(\); [^}]*setShowAdminMenu\(true\);[^}]*\}\}/,
  );
  assert.ok(menuButton, "the admin gear button opens the admin menu");
  assert.match(menuButton[0], /setSelectedProfile\(null\)/);
  assert.match(menuButton[0], /setShowAdminMenu\(true\)/);
  // The admin menu must be its own overlay, not a child of the profile sheet,
  // or closing the card would hide the menu that was just opened.
  assert.match(appSource, /\{isReady && isAdmin && showAdminMenu && \(/);
});

test("a granted VIP shows a congratulations popup on the next entry", () => {
  assert.match(appSource, /type VipGrantNotice = \{ id: string; expiresAt: string \| null \};/);
  assert.match(appSource, /vipGrants: VipGrantNotice\[\];/);
  assert.match(appSource, /notice\.vipGrants\.filter/);
  assert.match(appSource, /rewardNotice\.vipGrants\.map\(\(grant\) => \{/);
});

test("dismissing the popup acknowledges the VIP notices so it does not repeat", () => {
  assert.match(appSource, /vipGrantIds: notice\.vipGrants\.map\(\(\{ id \}\) => id\),/);
  assert.match(
    appSource,
    /vipGrantIds: notice\?\.vipGrants\.map\(\(\{ id \}\) => id\) \?\? \[\],/,
  );
});

test("the VIP grant copy is translated for every language", () => {
  const langs = ["en", "zh-CN", "zh-TW", "ja", "ko", "ru"];
  for (const key of ["rewardVipGrant", "vipGrantUntil", "vipGrantNoExpiry", "popupBodyVip"]) {
    const occurrences = appSource.split(`${key}:`).length - 1;
    assert.ok(
      occurrences >= langs.length + 1,
      `${key} is defined in the type and all ${langs.length} languages`,
    );
  }
});
