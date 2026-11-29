'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const {dayKey} = require('./store-model.js');
const backupPattern = /^kirana-auto-\d{4}-\d{2}-\d{2}\.json$/;

function startBackups({directory,readState}) {
  let latest = '';
  let writing = false;
  async function run() {
    if (writing) return;
    writing = true;
    try {
      await fs.mkdir(directory,{recursive:true,mode:0o700});
      const kept = (await fs.readdir(directory)).filter(file=>backupPattern.test(file)).sort();
      latest = kept.at(-1)?.slice(12,22) ?? '';
      const day = dayKey();
      const row = readState();
      if (!row || latest===day) return;
      const file = path.join(directory,`kirana-auto-${day}.json`);
      const temporary = file+`.${process.pid}.tmp`;
      await fs.writeFile(temporary,row.payload,{mode:0o600});
      await fs.rename(temporary,file);
      latest = day;
      for (const old of kept.slice(0,-13)) await fs.unlink(path.join(directory,old));
    } catch (error) {
      console.error('Automatic store backup failed:',error.message);
    } finally {
      writing = false;
    }
  }
  setInterval(run,10*60*1000).unref();
  run();
  return {lastBackup:()=>latest,run};
}

module.exports = {startBackups};
