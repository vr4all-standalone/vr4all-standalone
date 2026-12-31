const builds = new Map([
  ['virtua-racing-vr', {
    assetName: 'virtuaracing-quest-standalone-1.0.apk', title: 'Virtua Racing Standalone VR', tag: '1.0', size: 27350006,
    digest: 'sha256:9598d13e65a2e51b5c6b30f2389d0a02eec6a381d035b5aa35f545006e99e83f',
    url: 'https://pixelacos-vr.itch.io/virtua-racing-quest-standalone',
    downloadUrl: 'https://pixelacos-vr.itch.io/virtua-racing-quest-standalone/file/22308975',
    mirrorPath: '/upload2/game/5850555/22308975',
  }],
  ['stunt-race-fx-vr', {
    assetName: 'Stunt-Race-FX-VR-1.0.apk', title: 'Stunt Race FX VR', tag: '1.0', size: 16349079,
    digest: 'sha256:fc063d88f17b9a1c2c3ef6c740d11d9c728decad639fc6991691b694bac2e38c',
    url: 'https://pixelacos-vr.itch.io/stunt-race-fx-vr',
    downloadUrl: 'https://pixelacos-vr.itch.io/stunt-race-fx-vr/file/22163500',
    mirrorPath: '/upload2/game/5803329/22163500',
  }],
  ['screamer2-vr', {
    mirrorPath: '/upload2/game/5658897/21598399',
    assetName: 'Screamer2-VR-Pixelacos.apk', title: 'Screamer 2 VR Pixelacos', tag: '0.99-quest', size: 7272690,
    digest: 'sha256:09f8bbc9cd27f9b70744f76cf38aefc52888427ecdb86e0f764e7df421160d4f',
    url: 'https://pixelacos-vr.itch.io/screamer-2-vr',
    downloadUrl: 'https://pixelacos-vr.itch.io/screamer-2-vr/file/21598399',
  }],
  ['alien-isolation-setup', {
    assetName: 'AlienIsolationVR_Native_Setup_Beta2.zip', title: 'Alien: Isolation VR native setup', tag: 'Beta2',
    size: 17726563, digest: 'sha256:8ffaa8838ffe99e4a994599e8ea617cfeda28575720d7b3471dba6679969d3fd',
    url: 'https://www.patreon.com/ampgamedev/posts/alien-isolation-177085354',
    downloadUrl: 'https://www.patreon.com/file?h=177085354&m=798052036',
  }],
  ['lsd-vr-beta', {
    id: 'oxc8xpqkqdv7av5', assetName: 'lsd-vr-beta.apk', title: 'LSD VR · community beta', tag: 'community-beta',
    size: 7623670, digest: 'sha256:3701df94b7b9602dd4ffd3f1c685873d93c2bac00894eeb7a586da988ec6ef9a',
    url: 'https://www.mediafire.com/file/oxc8xpqkqdv7av5/lsd-vr-beta.apk/file',
  }],
  ['ut99-quest', {
    assetName: 'ut99quest.apk', title: 'UT99 Quest v1.1.1', tag: 'v1.1.1', size: 5884209,
    digest: 'sha256:62242e9672d08c82fd1387ca4eb79a38ab923cc97edfc380450c637614373bd2',
    url: 'https://ut99vr.pages.dev/', downloadUrl: 'https://ut99vr.pages.dev/ut99quest.apk',
  }],
  ['ppsspp-vr', {
    assetName: 'ppsspp_vr.apk', title: 'PPSSPP VR 2.0', tag: 'v2.0', size: 25655347,
    digest: 'sha256:3f1fb97942911d122e6b2c745189d32fb77fa316f4943fa9db0d3dec1e9276d9',
    url: 'https://www.ppsspp.org/download/', downloadUrl: 'https://www.ppsspp.org/files/2_0/ppsspp_vr.apk',
  }],
  ['cod4-xr', {
    id: 'wol2bg1wc8v43dd', assetName: 'COD4XR_0.5.9-r6-xr227.apk.zip',
    title: 'CoD 4 XR · Quest build 227', tag: 'xr227', size: 38619957,
    digest: 'sha256:4f370db74a59c755ec48656218f36dc92db5a46eacbaf012f7488b98a4daf991',
    url: 'https://www.vrports.org/post/cod-4-android-phonetablet-handheld-and-meta-quest-port',
  }],
  ['paperboat-online', {
    id: 'rio67qf2rp87aj9', assetName: 'PaperBoat-Android-OpenXR-6DoF-build21.apk.zip',
    title: 'PaperBoat Online · OpenXR build 21', tag: 'build21', size: 151436481,
    digest: 'sha256:fb13d5be48ae5d5a954c7ccd29fd5d726c072970e8456577d2b56a5256511a17',
    url: 'https://www.vrports.org/post/papermario-64-onlinemmovr',
  }],
]);

// VRPorts publishes fixed ZIP links, not a release feed. Never persist the expiring CDN URL.
function creatorRelease(key) {
  const build = builds.get(key);
  if (!build) throw new Error('Unknown creator build');
  return { ...build, creatorKey: key, stale: false, checkedAt: new Date().toISOString(),
    downloadUrl: build.downloadUrl || 'https://www.mediafire.com/file/' + build.id + '/' + build.assetName + '/file' };
}

function validateCreatorRelease(release) {
  const build = creatorRelease(release.creatorKey);
  for (const field of ['downloadUrl', 'assetName', 'size', 'digest']) {
    if (release[field] !== build[field]) throw new Error('Creator asset does not match the verified build');
  }
  return build;
}

async function mediaFireLink(page) {
  // MediaFire may redirect straight to the file instead of serving a download button.
  if ([301, 302, 303, 307, 308].includes(page.status)) {
    await page.body?.cancel();
    return page.headers.get('location');
  }
  if (!page.ok) {
    await page.body?.cancel();
    throw new Error('MediaFire download page unavailable (HTTP ' + page.status + '). Use Local APK with the APK or ZIP.');
  }
  const html = await page.text();
  const button = html.match(/<a\b[^>]*\bid=["']downloadButton["'][^>]*>/i)?.[0];
  return button?.match(/\bhref=["'](https:\/\/[^"']+)["']/i)?.[1];
}

async function openCreatorAsset(release, request = fetch) {
  const build = validateCreatorRelease(release);
  if (build.mirrorPath) {
    // itch.io issues a short-lived mirror link for this free upload. Do not cache it.
    const page = await request(build.downloadUrl, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
      headers: { Referer: build.url, 'X-Requested-With': 'XMLHttpRequest' },
    });
    if (!page.ok) await page.body?.cancel();
    const href = page.ok && (await page.json().catch(() => null))?.url;
    const link = typeof href === 'string' && URL.canParse(href) && new URL(href);
    if (!link || link.protocol !== 'https:' || link.username || link.password || link.port
      || !/^itchio-mirror\.[a-f0-9]{32}\.r2\.cloudflarestorage\.com$/.test(link.hostname)
      || link.pathname !== build.mirrorPath) {
      throw new Error('The verified ' + build.title + ' download is unavailable. Retry or select the Pixelacos APK with Local APK.');
    }
    const response = await request(link, { redirect: 'error', signal: AbortSignal.timeout(600000) });
    if (!response.ok || Number(response.headers.get('content-length')) !== build.size) {
      await response.body?.cancel();
      throw new Error('Unexpected ' + build.title + ' download. Check for a VR4ALL update or choose Local APK.');
    }
    return response;
  }
  if (build.creatorKey === 'alien-isolation-setup') {
    // The public attachment redirects to a short-lived Patreon download URL.
    const page = await request(build.downloadUrl, { redirect: 'manual', signal: AbortSignal.timeout(30000) });
    await page.body?.cancel();
    const href = page.headers.get('location');
    const link = URL.canParse(href) && new URL(href);
    if (![301, 302, 303, 307, 308].includes(page.status) || !link || link.protocol !== 'https:'
      || !/^c\d+\.patreonusercontent\.com$/i.test(link.hostname) || link.username || link.password || link.port) {
      throw new Error('The public Alien: Isolation installer is unavailable on Patreon. Retry later or check the creator’s post.');
    }
    const response = await request(link, { redirect: 'error', signal: AbortSignal.timeout(600000) });
    if (!response.ok || Number(response.headers.get('content-length')) !== build.size) {
      await response.body?.cancel();
      throw new Error('Patreon did not return the expected Alien: Isolation Beta 2 ZIP. Check for a VR4ALL update.');
    }
    return response;
  }
  if (!build.id) return request(build.downloadUrl, { redirect: 'error', signal: AbortSignal.timeout(600000) });
  let response;
  try {
    const page = await request(build.downloadUrl, { redirect: 'manual', signal: AbortSignal.timeout(20000) });
    const href = await mediaFireLink(page);
    const link = URL.canParse(href) && new URL(href);
    if (!link || link.protocol !== 'https:' || !/^download\d+\.mediafire\.com$/.test(link.hostname)
      || link.username || link.password || link.port || !link.pathname.endsWith('/' + build.id + '/' + build.assetName)) {
      throw new Error('MediaFire did not return the verified Quest file. Use Local APK with the APK or ZIP.');
    }
    response = await request(link, { redirect: 'error', signal: AbortSignal.timeout(600000) });
  } catch (error) {
    if (!(error instanceof TypeError) && error.name !== 'TimeoutError') throw error;
    const reason = error.cause?.code || error.cause?.message || error.message;
    throw new Error('MediaFire download failed (' + reason + '). Retry or use Local APK with the APK or ZIP.', { cause: error });
  }
  if (!response.ok || Number(response.headers.get('content-length')) !== build.size) {
    await response.body?.cancel();
    const reason = response.ok ? 'wrong file size' : 'HTTP ' + response.status;
    throw new Error('Unexpected MediaFire response (' + reason + '). Use Local APK with the APK or ZIP.');
  }
  return response;
}

module.exports = { creatorRelease, validateCreatorRelease, openCreatorAsset };
