// Run after npm run build. Exercise compiled Studio code without starting Electron or a real installer.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const Module = require('node:module');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ct-update-'));
const original = Module._load;
const autoUpdater = new (require('node:events').EventEmitter)();
let shutdowns = 0;
Module._load = function(id, ...rest) {
  if (id === 'electron') return {
    app:{getVersion:()=> '2.23.0',getAppPath:()=>tmp,getPath:()=>tmp,isPackaged:true},
    net:{isOnline:()=>true}
  };
  if (id === 'electron-updater') return {autoUpdater};
  return original.call(this,id,...rest);
};
const {StudioUpdater} = require('../dist/main/updater.js');
Module._load = original;
const make = () => new StudioUpdater({
  getAutoUpdateEnabled:()=>false, getCloudUrl:()=>'',getDataDir:()=>tmp,
  onStatusChanged:()=>{},onConfirmBeforeInstall:async()=>true,
  onShutdownServicesForInstall:async()=>{shutdowns++}
});
(async()=>{
  const u = make();
  const sum = crypto.createHash('sha256').update('expected').digest('hex');
  assert.equal(u.parseExpectedSha256(sum+'  update.exe','update.exe'),sum);
  assert.equal(u.parseExpectedSha256(sum+'  other.exe','update.exe'),null);
  const exe = path.join(tmp,'update.exe');
  fs.writeFileSync(exe,'modified');
  u.state.status='downloaded';
  u.stagedFullInstallerPath=exe;
  u.stagedFullInstallerVersion='2.24.0';
  u.stagedDigest=sum;
  assert.equal((await u.installUpdateNow()).ok,false);
  assert.equal(u.getState().status,'error');
  assert.equal(u.stagedFullInstallerPath,null);
  const setup = make();
  setup.state.availableVersion='2.24.0';
  setup.fetchTextWithRedirects=async()=>null;
  const res=await setup.installViaSetup();
  assert.equal(res.ok,false);
  assert.match(res.error,/verify/i);
  const delta=make();
  delta.stagedDigest=sum;
  delta.stagedDeltaZipPath=exe;
  fs.writeFileSync(exe,'expected');
  delta.stagedManifest='{"target":"original"}';
  delta.stagedDeltaManifestPath=path.join(tmp,'manifest.json');
  fs.writeFileSync(delta.stagedDeltaManifestPath,'{}');
  delta.state.status='downloaded';
  assert.equal((await delta.installUpdateNow()).ok,false);
  assert.equal(delta.stagedDeltaZipPath,null);
  assert.equal(shutdowns,0);
  console.log('Windows download and staging integrity checks passed.');
})().finally(()=>fs.rmSync(tmp,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1});
