import { readUploadSession } from '../src/api/uploadSession';
test('flat 201 creation and verified completion', () => {
  const created = {ok:true,upload_id:'a',state:'checking'};
  expect(readUploadSession(created)).toEqual(created);
  expect(readUploadSession(created,'a')).toBeNull();
  const done = {...created,state:'ready'};
  expect(readUploadSession(done,'a')).toEqual(done);
  expect(readUploadSession({ok:true,upload:done},'a')).toEqual(done);
  expect(readUploadSession(done,'b')).toBeNull();
  expect(readUploadSession({...done,ok:false})).toBeNull();
});
