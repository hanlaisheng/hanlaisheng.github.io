/* 源勺官网 · 自动同步最新版本
 * 页面静态内容始终内置一个可用的最新版兜底；打开页面时先读取本站 release.json
 * （由 GitHub Actions 定时从项目 Releases 同步，同源、无速率限制），失败再尝试
 * GitHub Releases API。自动更新下载按钮、版本号、体积、SHA-256 与结构化数据。
 * 以后发布新版本不需要再手动改官网。
 */
(function () {
  'use strict';
  var REPO = 'hanlaisheng/yuanshao';
  var LOCAL_MANIFEST = '/release.json';
  var API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
  var CACHE_KEY = 'ys_homepage_latest_release_v1';

  function all(sel) {
    return Array.prototype.slice.call(document.querySelectorAll(sel));
  }
  function setText(rel, text) {
    if (text === undefined || text === null || text === '') return;
    all('[data-rel="' + rel + '"]').forEach(function (el) {
      el.textContent = text;
    });
  }
  function mbOf(bytes) {
    return Math.max(1, Math.round(Number(bytes) / 1048576));
  }
  function fmtInt(n) {
    try { return Number(n).toLocaleString('en-US'); } catch (e) { return String(n); }
  }

  function apply(release) {
    try {
      if (!release || !release.tag_name) return false;
      var version = String(release.tag_name).replace(/^v/i, '');
      if (!/^\d+(\.\d+)+/.test(version)) return false;
      var assets = Array.isArray(release.assets) ? release.assets : [];
      var apk = assets.filter(function (a) { return /\.apk$/i.test(a.name || ''); });
      apk.sort(function (a, b) {
        var aa = /arm64/i.test(a.name || '') ? 0 : 1;
        var bb = /arm64/i.test(b.name || '') ? 0 : 1;
        return aa - bb;
      });
      var asset = apk[0];
      if (!asset) return false;
      var dl = asset.browser_download_url || asset.url || '';
      if (!dl) return false;

      var size = Number(asset.size) || 0;
      var mb = mbOf(size);
      var sha = String(asset.digest || asset.sha256 || '').replace(/^sha256:/i, '');
      var date = String(release.published_at || release.created_at || '').slice(0, 10);

      all('[data-rel="download"]').forEach(function (a) {
        a.setAttribute('href', dl);
      });
      if (release.html_url) {
        all('[data-rel="release-page"]').forEach(function (a) {
          a.setAttribute('href', release.html_url);
        });
      }
      setText('version', 'v' + version);
      setText('version-bare', version);
      setText('btn-meta', 'v' + version + ' · 约 ' + mb + ' MB · 免费');
      setText('btn-meta-android', 'v' + version + ' · android 7.0+ · 约 ' + mb + ' MB');
      setText('file-meta', asset.name + ' · 约 ' + mb + ' MB');
      if (size > 0) setText('size', fmtInt(size) + ' 字节（约 ' + mb + ' MB）');
      if (/^[a-f0-9]{64}$/i.test(sha)) setText('sha', sha.toUpperCase());
      if (date) setText('date', date);

      // 同步页面里的 SoftwareApplication 结构化数据
      try {
        var ld = document.querySelector('script[type="application/ld+json"]');
        if (ld) {
          var data = JSON.parse(ld.textContent);
          var graph = data && data['@graph'];
          if (Array.isArray(graph)) {
            graph.forEach(function (node) {
              if (node && node['@type'] === 'SoftwareApplication') {
                node.downloadUrl = dl;
                node.installUrl = release.html_url || node.installUrl;
                node.softwareVersion = version;
                if (size > 0) node.fileSize = String(size);
                if (date) node.dateModified = date;
              }
            });
            ld.textContent = JSON.stringify(data);
          }
        }
      } catch (e) {}

      document.documentElement.setAttribute('data-release-version', version);
      return true;
    } catch (e) {
      return false;
    }
  }

  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      return obj && obj.release ? obj.release : null;
    } catch (e) { return null; }
  }
  function writeCache(release) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), release: release }));
    } catch (e) {}
  }

  function fetchJson(url, timeoutMs) {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs || 8000) : null;
    var opts = {
      method: 'GET',
      cache: 'no-store',
      headers: { 'Accept': 'application/json' }
    };
    if (controller) opts.signal = controller.signal;
    return fetch(url, opts)
      .then(function (res) { return res.ok ? res.json() : Promise.reject(new Error('HTTP ' + res.status)); })
      .then(function (data) { if (timer) clearTimeout(timer); return data; },
            function (err) { if (timer) clearTimeout(timer); throw err; });
  }

  function load() {
    var cached = readCache();
    if (cached) apply(cached);
    if (typeof fetch !== 'function') return;

    // 1) 本站 release.json（GitHub Actions 定时同步，同源、稳定、无速率限制）
    // 2) 失败再回退 GitHub Releases API（无认证每小时 60 次，可能被共享 IP 限流）
    fetchJson(LOCAL_MANIFEST + '?t=' + Date.now(), 6000)
      .then(function (release) {
        if (!apply(release)) throw new Error('bad manifest');
        writeCache(release);
      })
      .catch(function () {
        return fetchJson(API, 8000).then(function (release) {
          if (apply(release)) writeCache(release);
        });
      })
      .catch(function () { /* 全部失败时保留页面内置兜底版本 */ });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', load);
  } else {
    load();
  }
})();