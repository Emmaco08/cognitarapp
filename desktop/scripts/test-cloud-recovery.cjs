// Run after build:ts. Exercise the production HTTP adapter without sending mail.
const assert = require('node:assert/strict');
const electron = require.resolve('electron');
require.cache[electron] = { id:electron, filename:electron, loaded:true, exports:{app:{isPackaged:false}} };
const { CloudAuthManager } = require('../dist/main/cloud-auth.js');

async function test() {
  const cloud = Object.create(CloudAuthManager.prototype);
  cloud.cloudUrl = 'https://cloud.example';
  const calls = [];
  const original = global.fetch;
  try {
    global.fetch = async (url, options) => {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.Authorization, undefined);
      calls.push([url, JSON.parse(options.body)]);
      return Response.json({ok:true, message:'ok', token:'never expose this'});
    };
    const email = 'admin@example.org';
    const code = '001237';
    const new_password = 'example-long';
    assert.equal((await cloud.resetPassword('invalid')).ok, false);
    assert.equal((await cloud.resetPassword(email,{code:'00123',new_password})).ok, false);
    assert.equal((await cloud.resetPassword(email,{code,new_password:'weak'})).ok, false);
    assert.equal(calls.length,0);
    assert.deepEqual(await cloud.resetPassword(' Admin@Example.org '), {ok:true,message:'ok'});
    assert.deepEqual(await cloud.resetPassword(email,{code,new_password}), {ok:true,message:'ok'});
    assert.deepEqual(calls,[
      ['https://cloud.example/api/v1/auth/password-reset/request',{email}],
      ['https://cloud.example/api/v1/auth/password-reset/confirm',{email,code,new_password}]
    ]);
    global.fetch = async () => Response.json({ok:false,message:'Code expired'}, {status:400});
    assert.deepEqual(await cloud.resetPassword(email,{code,new_password}),{ok:false,message:'Code expired'});
    global.fetch = async () => { throw new Error('offline'); };
    assert.equal((await cloud.resetPassword(email)).ok,false);
    assert.equal(cloud.lastOffline,true);
  } finally {
    global.fetch = original;
  }
}
test().then(() => console.log('Cloud password recovery contract passed.')).catch(e => {
  console.error(e);
  process.exitCode = 1;
});
