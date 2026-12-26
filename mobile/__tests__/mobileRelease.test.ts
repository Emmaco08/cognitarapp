import { checkAndroidRelease, stableMobileRelease } from '../src/api/mobileRelease';

function build(version: string) {
  const name = 'CogniTara-Mobile-v' + version + '-android.apk';
  const tag_name = 'mobile-v' + version;
  return { draft: false, prerelease: false, tag_name, assets: [{name, size: 1024, state: 'uploaded',
    browser_download_url: 'https://github.com/Emmaco08/cognitarapp/releases/download/' + tag_name + '/' + name}] };
}

test('only stable, uploaded Android assets from the official repo qualify', () => {
  expect(stableMobileRelease([
    {...build('99.0.0'), tag_name: 'v99.0.0'}, {...build('77.0.0'), prerelease: true},
    {...build('5.0.0'), draft: true}, {...build('8.0.0'), assets: []},
    {...build('9.0.0'), assets: [{...build('9.0.0').assets[0], browser_download_url:'https://example.org/file'}]},
    build('1.10.0'), build('1.9.0')
  ])?.version).toBe('1.10.0');
});

test('no downgrades, no portal credentials and no false all-clear on failure', async () => {
  const original = global.fetch;
  const fetcher = jest.fn().mockResolvedValue({ok:true, json:async()=>[build('1.7.0')]});
  global.fetch = fetcher;
  try {
    await expect(checkAndroidRelease('1.8.0')).resolves.toBeNull();
    await expect(checkAndroidRelease('1.7.0')).resolves.toBeNull();
    await expect(checkAndroidRelease('1.6.0')).resolves.toMatchObject({version:'1.7.0'});
    expect(fetcher.mock.calls[0][1].credentials).toBe('omit');
    expect(fetcher.mock.calls[0][1].headers.Authorization).toBeUndefined();
    fetcher.mockResolvedValue({ok:false});
    await expect(checkAndroidRelease('1.7.0')).rejects.toThrow();
  } finally {global.fetch = original;}
});
