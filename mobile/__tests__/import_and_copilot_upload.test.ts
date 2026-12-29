import {
  MAX_CLIENT_UPLOAD_BYTES,
  base64ByteSize,
  cleanBase64ImageDataUrl,
  cleanBase64String,
  isBinaryImportFile,
  isImageImportFile,
  isSupportedCopilotAttachment,
} from '../src/utils/importFileUtils';
import { attachmentRequest, imageMime, uploadLimit } from '../src/api/copilotAttachments';
import { readUploadSession } from '../src/api/uploadSession';

describe('Import exam & Copilot upload helpers', () => {
  test('recognizes binary documents (DOCX, PDF, XLSX) and images accurately', () => {
    expect(isBinaryImportFile('biology.xlsx')).toBe(true);
    expect(isBinaryImportFile('paper.docx')).toBe(true);
    expect(isBinaryImportFile('scan.pdf')).toBe(true);
    expect(isBinaryImportFile('page1.jpg')).toBe(true);
    expect(isBinaryImportFile('questions.csv', 'text/csv')).toBe(false);
    expect(isBinaryImportFile('export.json', 'application/json')).toBe(false);
    expect(isImageImportFile('photo.webp')).toBe(true);
    expect(isImageImportFile('notes.txt', 'text/plain')).toBe(false);
  });

  test('accepts all supported Copilot document and image types while rejecting executables', () => {
    for (const file of [
      ['exam.pdf', 'application/pdf'],
      ['bank.docx', 'application/octet-stream'],
      ['sheet.xlsx', 'application/octet-stream'],
      ['sheet.csv', 'application/vnd.ms-excel'],
      ['export.json', 'application/json'],
      ['notes.txt', 'text/plain'],
      ['photo.jpg', 'image/jpeg'],
      ['scan.png', 'image/png'],
    ]) {
      expect(isSupportedCopilotAttachment(file[0], file[1])).toBe(true);
    }
    expect(isSupportedCopilotAttachment('malware.exe', 'application/octet-stream')).toBe(false);
    expect(isSupportedCopilotAttachment('archive.zip', 'application/zip')).toBe(false);
  });

  test('cleans whitespace/newlines and normalizes image data URLs and byte size', () => {
    expect(cleanBase64String('data:image/jpg;base64, /9j/\nAAAA ==')).toBe('/9j/AAAA==');
    expect(cleanBase64ImageDataUrl('data:image/jpg;base64,/9j/\nAAAA')).toBe('data:image/jpeg;base64,/9j/AAAA');
    expect(cleanBase64ImageDataUrl('iVBORw0KGgoAAA==')).toBe('data:image/png;base64,iVBORw0KGgoAAA==');
    expect(imageMime(' /9j/\nAAAA ')).toBe('image/jpeg');
    expect(base64ByteSize('QUJDRA==')).toBe(4);
    expect(uploadLimit).toBe(3_200_000);
    expect(MAX_CLIENT_UPLOAD_BYTES).toBe(3_200_000);
  });

  test('preserves natural exam/question creation prompts and supports both flat and nested upload responses', () => {
    expect(attachmentRequest('add questions to SS2 Biology', true)).toBe('add questions to SS2 Biology');
    expect(attachmentRequest('create an exam from this', true)).toBe('create an exam from this');
    expect(attachmentRequest('', false)).toMatch(/Summarise/);
    expect(attachmentRequest('', true)).toMatch(/Describe what you can see/);
    expect(attachmentRequest('', true, 'scan')).toMatch(/Extract the existing questions/);

    const flat = { ok: true, upload_id: 'u1', state: 'ready' };
    const both = { ok: true, upload_id: 'u1', state: 'ready', upload: { upload_id: 'u1', state: 'ready' } };
    expect(readUploadSession(flat, 'u1')).toMatchObject({ upload_id: 'u1', state: 'ready' });
    expect(readUploadSession(both, 'u1')).toMatchObject({ upload_id: 'u1', state: 'ready' });
  });
});
