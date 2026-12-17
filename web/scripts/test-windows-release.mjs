// Run with Node 22.18+ using node --test scripts/test-windows-release.mjs
import { test } from "node:test";
import assert from "node:assert/strict";

function release(version) {
  const tag_name = "v" + version;
  const name = `CogniTara-Studio-Setup-${version}-x64.exe`;
  return {
    tag_name,
    assets: [
      {name, browser_download_url: `https://github.com/Emmaco08/cognitarapp/releases/download/${tag_name}/${name}`},
      {name:"SHA256SUMS.txt"},
    ],
  };
}

test("Only complete Windows releases can replace the last verified installer", async t => {
  const {LATEST_WINDOWS_RELEASE: pinned, resolveLatestWindowsInstaller: resolve} = await import("../lib/releases.ts");
  const fallback = {version:pinned.tag, url:release(pinned.version).assets[0].browser_download_url};
  const newer = release("99.0.1");
  const fetchMock = t.mock.method(globalThis, "fetch", async () => { throw Error("offline"); });
  assert.deepEqual(await resolve(), fallback);
  for (const bad of [
    release("1.0.1"),
    release("99.0.1-beta"),
    {...newer, prerelease:true},
    {...newer, draft:true},
    {...newer, assets:newer.assets.slice(0,1)},
    {...newer, assets:release("99.0.0").assets},
    {...newer, assets:[{...newer.assets[0],browser_download_url:"https://example.org/setup.exe"},newer.assets[1]]},
  ]) {
    fetchMock.mock.mockImplementation(async () => Response.json(bad));
    assert.deepEqual(await resolve(), fallback);
  }
  fetchMock.mock.mockImplementation(async () => Response.json(newer));
  const expected = {version:newer.tag_name,url:newer.assets[0].browser_download_url};
  assert.deepEqual(await resolve(), expected);
  fetchMock.mock.mockImplementation(async () => { throw Error("offline"); });
  assert.deepEqual(await resolve(), expected);
});
