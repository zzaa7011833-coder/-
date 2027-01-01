'use strict';

const fs = require('node:fs');
const path = require('node:path');

function emptyDb() {
  return { version: 1, groups: {}, users: {}, marks: {}, sent: {} };
}

class Store {
  constructor(file) {
    this.file = file;
    this.data = emptyDb();
    this.load();
  }

  load() {
    try {
      const raw = fs.readFileSync(this.file, 'utf8');
      const parsed = JSON.parse(raw);
      this.data = Object.assign(emptyDb(), parsed);
      this.data.groups = this.data.groups || {};
      this.data.users = this.data.users || {};
      this.data.marks = this.data.marks || {};
      this.data.sent = this.data.sent || {};
    } catch (err) {
      if (err.code !== 'ENOENT') console.error('[store] read failed:', err.message);
    }
  }

  save() {
    const dir = path.dirname(this.file);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2));
    fs.renameSync(tmp, this.file);
  }
}

module.exports = { Store };
