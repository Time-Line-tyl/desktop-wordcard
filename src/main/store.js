'use strict';

const fs = require('fs');
const path = require('path');

function createStore(dir) {
  fs.mkdirSync(dir, { recursive: true });

  function filePath(name) {
    return path.join(dir, `${name}.json`);
  }

  function load(name, fallback) {
    const file = filePath(name);
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (err) {
      if (err.code !== 'ENOENT') {
        try {
          fs.renameSync(file, `${file}.corrupt-${Date.now()}`);
        } catch (_) { /* 备份失败不阻塞启动 */ }
      }
      return fallback;
    }
  }

  function save(name, data) {
    const file = filePath(name);
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
    fs.renameSync(tmp, file);
  }

  return { load, save };
}

module.exports = { createStore };
